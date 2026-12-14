import { logger } from '@/server/core/utils/logger';
import { safeGet, safeSave } from '@/src/db/dbService';
import { wrapCronJob, Sentry } from '@/server/core/observability/sentry';

export interface ModelQuotaLedgerState {
  rpmWindow: number[]; // timestamps in ms (rolling 60s window)
  tpmUsed: number;
  rpdUsed: number;
  lastResetPT: string; // e.g. "2026-09-24" in America/Los_Angeles
  lastUsedAt: number; // timestamp in ms
  activeRequests: number; // in-flight count
  consecutive429: number; // count of consecutive 429 hits
  cooldownUntil: number; // timestamp in ms
}

export type KeyQuotaLedger = Map<string, ModelQuotaLedgerState>; // modelName -> state

const GLOBAL_QUOTA_LEDGER = new Map<string, KeyQuotaLedger>(); // keyId -> KeyQuotaLedger
const GLOBAL_MODEL_COOLDOWN_MAP = new Map<string, { until: number; recent503Count: number; last503At: number }>();

/**
 * Returns Pacific Time (PT) date string (YYYY-MM-DD)
 * Critical: Google AI Studio RPD resets at 00:00 Pacific Time.
 */
export function getPacificDateString(date = new Date()): string {
  try {
    const ptString = date.toLocaleDateString('en-US', {
      timeZone: 'America/Los_Angeles',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    // ptString is MM/DD/YYYY, convert to YYYY-MM-DD
    const [month, day, year] = ptString.split('/');
    return `${year}-${month}-${day}`;
  } catch {
    return date.toISOString().split('T')[0];
  }
}

/**
 * Initializes or gets ledger state for a specific key and model
 */
export function getModelLedgerState(keyId: string, modelName: string): ModelQuotaLedgerState {
  if (!GLOBAL_QUOTA_LEDGER.has(keyId)) {
    GLOBAL_QUOTA_LEDGER.set(keyId, new Map());
  }
  const keyMap = GLOBAL_QUOTA_LEDGER.get(keyId)!;

  const todayPT = getPacificDateString();

  if (!keyMap.has(modelName)) {
    keyMap.set(modelName, {
      rpmWindow: [],
      tpmUsed: 0,
      rpdUsed: 0,
      lastResetPT: todayPT,
      lastUsedAt: 0,
      activeRequests: 0,
      consecutive429: 0,
      cooldownUntil: 0,
    });
  }

  const state = keyMap.get(modelName)!;

  // Check if Pacific Day has rolled over (Midnight Pacific Time Reset)
  if (state.lastResetPT !== todayPT) {
    state.rpdUsed = 0;
    state.tpmUsed = 0;
    state.rpmWindow = [];
    state.consecutive429 = 0;
    state.cooldownUntil = 0;
    state.lastResetPT = todayPT;
  }

  // Purge RPM timestamps older than 60 seconds
  const now = Date.now();
  state.rpmWindow = state.rpmWindow.filter((ts) => now - ts < 60000);

  return state;
}

/**
 * Checks if a global model is in high demand cooldown (503 circuit breaker)
 */
export function isGlobalModelCooldown(modelName: string): boolean {
  const entry = GLOBAL_MODEL_COOLDOWN_MAP.get(modelName);
  if (!entry) return false;
  if (Date.now() > entry.until) {
    GLOBAL_MODEL_COOLDOWN_MAP.delete(modelName);
    return false;
  }
  return true;
}

/**
 * Records a 503 High Demand hit on a model across keys to trigger global model circuit breaker
 */
export function recordModel503Hit(modelName: string) {
  const now = Date.now();
  const entry = GLOBAL_MODEL_COOLDOWN_MAP.get(modelName) || { until: 0, recent503Count: 0, last503At: 0 };

  if (now - entry.last503At < 120000) {
    entry.recent503Count += 1;
  } else {
    entry.recent503Count = 1;
  }
  entry.last503At = now;

  if (entry.recent503Count >= 3) {
    // 3 keys failed with 503 on this model in 2 minutes -> pause model globally for 45s
    entry.until = now + 45000;
    logger.warn(`[QuotaLedger] Global Model Cooldown triggered for '${modelName}' (45s) due to ${entry.recent503Count} consecutive 503 spikes.`);
  }

  GLOBAL_MODEL_COOLDOWN_MAP.set(modelName, entry);
}

/**
 * Records a 429 RESOURCE_EXHAUSTED event on key::model with exponential backoff (5m -> 10m -> 15m)
 */
export function recordKeyModel429(keyId: string, modelName: string) {
  const state = getModelLedgerState(keyId, modelName);
  state.consecutive429 = (state.consecutive429 || 0) + 1;

  // Exponential cooldown duration: 5min -> 10min -> 15min max
  const durationMs = Math.min(15 * 60 * 1000, (state.consecutive429 * 5) * 60 * 1000);
  state.cooldownUntil = Date.now() + durationMs;

  logger.warn(
    `[QuotaLedger] Key ${keyId.slice(0, 8)} marked 429 COOLDOWN for '${modelName}' for ${durationMs / 1000}s (Hit #${state.consecutive429}).`
  );
}

/**
 * Records start of an in-flight request
 */
export function recordRequestStart(keyId: string, modelName: string, estimatedTokens = 400) {
  const state = getModelLedgerState(keyId, modelName);
  const now = Date.now();
  state.rpmWindow.push(now);
  state.tpmUsed += estimatedTokens;
  state.rpdUsed += 1;
  state.lastUsedAt = now;
  state.activeRequests = (state.activeRequests || 0) + 1;
}

/**
 * Records end of an in-flight request
 */
export function recordRequestEnd(keyId: string, modelName: string, isSuccess = true) {
  const state = getModelLedgerState(keyId, modelName);
  state.activeRequests = Math.max(0, (state.activeRequests || 1) - 1);
  if (isSuccess) {
    state.consecutive429 = 0;
  }
}

/**
 * Backward compatible recordQuotaUsage
 */
export function recordQuotaUsage(keyId: string, modelName: string, estimatedTokens = 400) {
  recordRequestStart(keyId, modelName, estimatedTokens);
}

/**
 * Checks if key is within limits for a model (with 20% pool reserve)
 */
export function checkKeyQuotaAvailable(
  keyId: string,
  modelName: string,
  rpmLimit: number,
  rpdLimit: number,
  isCronOrBulk = false
): boolean {
  if (isGlobalModelCooldown(modelName)) {
    return false;
  }

  const state = getModelLedgerState(keyId, modelName);
  const now = Date.now();

  // 1. Check Cooldown
  if (state.cooldownUntil && state.cooldownUntil > now) {
    return false;
  }

  // 2. Check RPM (rolling 60s)
  if (state.rpmWindow.length >= rpmLimit) {
    return false;
  }

  // 3. Check RPD limit with 20% reserve for interactive user traffic
  const maxAllowedRatio = isCronOrBulk ? 0.5 : 0.8; // Cron capped at 50%, normal at 80% to protect against 429
  if (state.rpdUsed >= rpdLimit * maxAllowedRatio) {
    return false;
  }

  return true;
}

/**
 * Persist quota ledger snapshot to Firestore
 */
export async function persistQuotaLedger(): Promise<void> {
  try {
    const snapshot: Record<string, Record<string, any>> = {};
    for (const [keyId, keyMap] of GLOBAL_QUOTA_LEDGER.entries()) {
      snapshot[keyId] = {};
      for (const [model, state] of keyMap.entries()) {
        snapshot[keyId][model] = {
          rpmWindowCount: state.rpmWindow.length,
          tpmUsed: state.tpmUsed,
          rpdUsed: state.rpdUsed,
          lastResetPT: state.lastResetPT,
          lastUsedAt: state.lastUsedAt,
          consecutive429: state.consecutive429,
          cooldownUntil: state.cooldownUntil,
        };
      }
    }

    await safeSave('system_state', {
      id: 'quota_ledger_snapshot',
      updatedAt: new Date().toISOString(),
      snapshot,
    });
  } catch (err: any) {
    logger.warn('[QuotaLedger] Failed persisting quota ledger snapshot:', err?.message || err);
  }
}

/**
 * Load quota ledger snapshot from Firestore on boot
 */
export async function loadQuotaLedger(): Promise<void> {
  try {
    const docs = await safeGet('system_state');
    const record = docs.find((d: any) => d.id === 'quota_ledger_snapshot');
    if (record && record.snapshot) {
      const todayPT = getPacificDateString();
      for (const [keyId, models] of Object.entries(record.snapshot)) {
        if (!GLOBAL_QUOTA_LEDGER.has(keyId)) {
          GLOBAL_QUOTA_LEDGER.set(keyId, new Map());
        }
        const keyMap = GLOBAL_QUOTA_LEDGER.get(keyId)!;
        for (const [model, stateData]: [string, any] of Object.entries(models as any)) {
          if (stateData.lastResetPT === todayPT) {
            keyMap.set(model, {
              rpmWindow: [], // reset rolling window on boot for freshness
              tpmUsed: stateData.tpmUsed || 0,
              rpdUsed: stateData.rpdUsed || 0,
              lastResetPT: todayPT,
              lastUsedAt: stateData.lastUsedAt || 0,
              activeRequests: 0,
              consecutive429: stateData.consecutive429 || 0,
              cooldownUntil: stateData.cooldownUntil || 0,
            });
          }
        }
      }
      logger.info('[QuotaLedger] Successfully loaded quota ledger snapshot from Firestore.');
    }
  } catch (err: any) {
    logger.warn('[QuotaLedger] Note loading quota ledger snapshot:', err?.message || err);
  }
}

/**
 * Daily Pacific Time Midnight Reset Cron Job wrapper
 */
export async function runPacificMidnightResetCron() {
  return wrapCronJob('pacific_midnight_quota_reset', async () => {
    const todayPT = getPacificDateString();
    let resetCount = 0;

    for (const [keyId, keyMap] of GLOBAL_QUOTA_LEDGER.entries()) {
      for (const [model, state] of keyMap.entries()) {
        if (state.lastResetPT !== todayPT) {
          state.rpdUsed = 0;
          state.tpmUsed = 0;
          state.rpmWindow = [];
          state.consecutive429 = 0;
          state.cooldownUntil = 0;
          state.lastResetPT = todayPT;
          resetCount++;
        }
      }
    }
    logger.info(`[QuotaLedger] Pacific midnight reset executed for ${resetCount} model state entries. New PT date: ${todayPT}`);
  });
}

export function getGlobalLedgerSnapshot() {
  const result: Record<string, any> = {};
  for (const [keyId, keyMap] of GLOBAL_QUOTA_LEDGER.entries()) {
    result[keyId] = {};
    for (const [model, state] of keyMap.entries()) {
      result[keyId][model] = {
        rpdUsed: state.rpdUsed,
        tpmUsed: state.tpmUsed,
        rpmCurrent: state.rpmWindow.length,
        activeRequests: state.activeRequests || 0,
        consecutive429: state.consecutive429 || 0,
        cooldownUntil: state.cooldownUntil || 0,
        lastResetPT: state.lastResetPT,
      };
    }
  }
  return result;
}
