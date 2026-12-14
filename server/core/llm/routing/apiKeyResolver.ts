import { getAntiLimitConfig } from '@/src/lib/antiLimit';
import { getApiKeys } from '@/src/lib/admin/apiKeys';

export interface ResolvedKeyContext {
  key: string;
  source: 'user_key' | 'flagship' | 'tier2' | 'tier3';
  keyId?: string;
}

function isRealApiKey(key?: string): boolean {
  if (!key || typeof key !== 'string') return false;
  const k = key.trim();
  if (k.length < 15) return false;
  if (k.includes('•') || k.includes('\u2022') || k.includes('*') || /[\u0080-\uFFFF]/.test(k)) {
    return false;
  }
  if (
    k.startsWith('key_') ||
    k.startsWith('admin_key_') ||
    k.startsWith('user_custom_') ||
    k.startsWith('client_') ||
    k.startsWith('bound_') ||
    k.startsWith('env_') ||
    k.includes('demo_key') ||
    k.includes('backup_key_satset') ||
    k.includes('satset_01') ||
    k.includes('satset_02') ||
    k.includes('GeminiPoolKey') ||
    k.includes('DefaultKey')
  ) {
    return false;
  }
  return k.startsWith('AIzaSy') || k.length >= 25;
}

/**
 * Resolves the API key to use based on strict priority order:
 * 1. User's own custom API key (from ApiKeySettingsView / antiLimit config)
 * 2. Admin API key pool (active real keys in admin pool with auto-rotation)
 * 3. System environment variable (process.env.GEMINI_API_KEY) as ultimate fallback
 */
export function resolveApiKey(customApiKeyInput?: string, clientAccessCode?: string): ResolvedKeyContext {
  // 1. User custom key check
  const antiLimitCfg = getAntiLimitConfig(clientAccessCode);
  const userKey = (customApiKeyInput || antiLimitCfg.customApiKey || '').trim();

  if (isRealApiKey(userKey)) {
    return {
      key: userKey,
      source: 'user_key',
    };
  }

  // Check antiLimit multi-keys array if configured by user
  if (Array.isArray(antiLimitCfg.apiKeys) && antiLimitCfg.apiKeys.length > 0) {
    const validUserKey = antiLimitCfg.apiKeys.find((k) => isRealApiKey(k));
    if (validUserKey) {
      return {
        key: validUserKey.trim(),
        source: 'user_key',
      };
    }
  }

  // 2. Admin API key pool resolution with Auto-Rotation (Least-Used & Health check)
  const now = Date.now();
  const adminKeys = getApiKeys().filter(
    (k) => k.status === 'active' &&
           isRealApiKey(k.key) &&
           (k.dailyUsage || 0) < (k.dailyLimit || 1000) &&
           (!k.cooldownUntil || now > k.cooldownUntil)
  );

  if (adminKeys.length > 0) {
    const sortedKeys = [...adminKeys].sort(
      (a, b) => (a.dailyUsage || 0) - (b.dailyUsage || 0)
    );
    const selectedKey = sortedKeys[0];
    return {
      key: selectedKey.key,
      source: 'flagship',
      keyId: selectedKey.id,
    };
  }

  // Fallback within admin pool: try any active real key not in cooldown
  const allActiveAdminKeys = getApiKeys().filter((k) => k.status === 'active' && isRealApiKey(k.key));
  if (allActiveAdminKeys.length > 0) {
    const selectedKey = allActiveAdminKeys[0];
    return {
      key: selectedKey.key,
      source: 'flagship',
      keyId: selectedKey.id,
    };
  }

  // 3. Fallback to server environment key if available when admin pool is empty
  const envKey = (typeof process !== 'undefined' && process.env && process.env.GEMINI_API_KEY) || '';
  if (isRealApiKey(envKey)) {
    return {
      key: envKey.trim(),
      source: 'flagship',
    };
  }

  throw new Error('Semua model dan API key sedang tidak tersedia. Silakan masukkan API Key di menu Anti Limit.');
}

