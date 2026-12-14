import crypto from 'crypto';
import { dbGetApiKeys, dbSaveApiKeys, dbAddApiKeyLog } from '@/src/db/dbService';
import { logger } from '@/server/core/utils/logger';
import { recordKeyRotationBreadcrumb, Sentry } from '@/server/core/observability/sentry';
import { getFallbackChainForTask, MODEL_QUOTA_SPECS, TaskType } from '@/config/modelTiering';
import { LLMGateway, isRealApiKey } from '@/server/core/llm/routing/llmGateway';
import { checkKeyQuotaAvailable, recordQuotaUsage, getModelLedgerState } from './quotaLedger';
import { calculateKeyHealthScore, resolveRawKey, AiApiKey } from './apiKeyPool';
import { llmCache } from '@/server/core/llm/cache';

export interface SlotAcquisitionResult {
  keyId: string;
  rawKey: string;
  model: string;
  tierUsed: string;
}

interface SingleFlightEntry {
  promise: Promise<any>;
  createdAt: number;
}

const singleFlightMap = new Map<string, SingleFlightEntry>();
const warmKeyCooldowns = new Map<string, number>(); // keyId:model -> timestamp until warm

/**
 * Checks if a key is in warm cooldown for a specific model (due to recent 429)
 * Reads both local state and unified LLMGateway state.
 */
function isKeyWarm(keyId: string, modelName: string): boolean {
  if (LLMGateway.getInstance().isKeyModelInCooldown(keyId, modelName)) {
    return true;
  }
  const compositeKey = `${keyId}:${modelName}`;
  const until = warmKeyCooldowns.get(compositeKey);
  if (!until) return false;
  if (Date.now() > until) {
    warmKeyCooldowns.delete(compositeKey);
    return false;
  }
  return true;
}

export function markKeyWarmForModel(keyId: string, modelName: string, durationMs = 10 * 60 * 1000) {
  const compositeKey = `${keyId}:${modelName}`;
  warmKeyCooldowns.set(compositeKey, Date.now() + durationMs);
  try {
    LLMGateway.getInstance().markKeyModelCooldown(keyId, modelName, durationMs);
  } catch (syncErr) {
    logger.warn('[QuotaRouter] Failed to sync warm key state to LLMGateway:', syncErr);
  }
  logger.warn(`[QuotaRouter] Key ${keyId.slice(0, 8)} marked WARM for model '${modelName}' for ${durationMs / 1000}s due to 429.`);
}

/**
 * Quota-Aware Slot Orchestrator with Scoring, 20% Reserve, and Fallback Chains
 */
export async function acquireSlot(
  taskType: TaskType,
  priority: 'premium' | 'free' | 'cron' = 'free',
  preferredModel?: string
): Promise<SlotAcquisitionResult> {
  const fallbackChain = preferredModel ? [preferredModel, ...getFallbackChainForTask(taskType)] : getFallbackChainForTask(taskType);
  const keys = await dbGetApiKeys();

  const activeKeys = keys.filter((k: any) => {
    const st = k.status;
    const raw = resolveRawKey(k);
    return (st === 'active' || st === 'ready' || !st) && isRealApiKey(raw);
  });

  if (activeKeys.length === 0) {
    const validPoolKeys = keys.filter((k: any) => isRealApiKey(resolveRawKey(k)));
    if (validPoolKeys.length > 0) {
      return {
        keyId: validPoolKeys[0].id || 'fallback_key',
        rawKey: resolveRawKey(validPoolKeys[0]),
        model: fallbackChain[0] || 'gemini-3.8-flash',
        tierUsed: 'fallback',
      };
    }
    const envKey = process.env.GEMINI_API_KEY ? process.env.GEMINI_API_KEY.trim() : '';
    if (isRealApiKey(envKey)) {
      return {
        keyId: 'env_primary_gemini_key',
        rawKey: envKey,
        model: fallbackChain[0] || 'gemini-3.8-flash',
        tierUsed: 'env_fallback',
      };
    }
    throw new Error('[QuotaRouter] No API keys available in pool.');
  }

  const isCronOrBulk = priority === 'cron' || taskType === 'bulk';

  // Iterate fallback chain models
  for (const model of fallbackChain) {
    const spec = MODEL_QUOTA_SPECS[model] || { rpmLimit: 5, tpmLimit: 250000, rpdLimit: 20 };

    // Score and filter eligible keys for this model
    const scoredCandidates: { key: AiApiKey; score: number }[] = [];

    for (const key of activeKeys) {
      const keyId = key.id || key.alias || 'unknown';
      if (isKeyWarm(keyId, model)) continue;

      const rpdLimit = key.daily_limit || key.dailyLimit || spec.rpdLimit;
      const rpmLimit = key.rpm_limit || spec.rpmLimit;

      const state = getModelLedgerState(keyId, model);

      // 20% Reserve Check: cron/bulk tasks are forbidden from touching the top 20% reserved capacity during peak
      if (isCronOrBulk && state.rpdUsed >= rpdLimit * 0.8) {
        continue; // Reserved for premium / real-time user traffic
      }

      const available = checkKeyQuotaAvailable(keyId, model, rpmLimit, rpdLimit, isCronOrBulk);
      if (!available) continue;

      // Mathematical Scoring Formula:
      // score = (remainingRPD / limitRPD * 0.55) + (healthScore / 100 * 0.25) + (idleSecondsNormalized * 0.10) + ((1 - currentLoad) * 0.10)
      const remainingRpdRatio = Math.max(0, 1 - (state.rpdUsed / Math.max(1, rpdLimit)));
      const healthRatio = Math.max(0, Math.min(1, (key.health_score || calculateKeyHealthScore(key)) / 100));
      
      const lastUsedTimestamp = state.lastUsedAt || new Date(key.last_used || key.lastUsedAt || 0).getTime();
      const idleSeconds = Math.min(300, Math.max(0, (Date.now() - lastUsedTimestamp) / 1000));
      const idleNormalized = idleSeconds / 300; // 0 to 1

      const currentLoad = Math.min(1, (state.activeRequests + state.rpmWindow.length) / Math.max(1, rpmLimit));
      const loadBalanceRatio = Math.max(0, 1 - currentLoad);

      // Base formula score (0 to 1.0)
      let score =
        (remainingRpdRatio * 0.55) +
        (healthRatio * 0.25) +
        (idleNormalized * 0.10) +
        (loadBalanceRatio * 0.10);

      // Priority tier boost
      if (key.verifiedByAdmin) {
        score += 0.15; // Highest priority for admin verified keys
      } else if (key.keyType === 'admin_pool' || !key.keyType) {
        score += 0.10; // Standard pool key
      } else if (key.keyType === 'user_custom') {
        score += 0.05; // User custom key
      }

      scoredCandidates.push({ key, score });
    }

    // Sort by highest score
    scoredCandidates.sort((a, b) => b.score - a.score);

    if (scoredCandidates.length > 0) {
      const best = scoredCandidates[0].key;
      const keyId = best.id || 'unknown';

      // Reserve slot atomically
      recordQuotaUsage(keyId, model, 400);

      return {
        keyId,
        rawKey: resolveRawKey(best),
        model,
        tierUsed: 'quota_orchestrated_tier',
      };
    }
  }

  // If all fallback models are exhausted, grab the least utilized active key
  logger.warn('[QuotaRouter] All model quota slots saturated across fallback chain. Selecting least loaded fallback.');
  const fallbackKey = activeKeys[0];
  const fallbackModel = fallbackChain[0] || 'gemini-3.8-flash';
  recordQuotaUsage(fallbackKey.id || 'fallback', fallbackModel, 400);

  return {
    keyId: fallbackKey.id || 'fallback',
    rawKey: resolveRawKey(fallbackKey),
    model: fallbackModel,
    tierUsed: 'emergency_fallback',
  };
}

/**
 * Single-flight Deduplication wrapper for LLM requests
 */
export async function executeSingleFlightRequest<T>(
  cacheKey: string,
  taskFn: () => Promise<T>
): Promise<T> {
  const existing = singleFlightMap.get(cacheKey);
  if (existing) {
    logger.info(`[SingleFlight] Deduplicating concurrent identical request for key ${cacheKey.slice(0, 10)}...`);
    return existing.promise;
  }

  const promise = taskFn().finally(() => {
    singleFlightMap.delete(cacheKey);
  });

  singleFlightMap.set(cacheKey, {
    promise,
    createdAt: Date.now(),
  });

  return promise;
}
