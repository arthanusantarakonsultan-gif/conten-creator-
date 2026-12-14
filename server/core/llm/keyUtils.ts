import { GoogleGenAI } from '@google/genai';

export function isRealApiKey(key?: string): boolean {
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

export function maskApiKeyStr(key: string): string {
  if (!key) return '••••••••';
  if (key.length <= 10) return `${key.slice(0, 3)}••••${key.slice(-2)}`;
  return `${key.slice(0, 6)}••••${key.slice(-4)}`;
}

export function getGeminiClient(customApiKey?: string) {
  const keyToUse = customApiKey && customApiKey.trim() ? customApiKey.trim() : process.env.GEMINI_API_KEY;
  if (!keyToUse) {
    throw new Error('API Key Gemini tidak dikonfigurasi. Silakan atur di Pengaturan Anti Limit.');
  }
  return new GoogleGenAI({
    apiKey: keyToUse,
  });
}
