import { describe, it, expect, vi, beforeEach } from 'vitest';
import { LLMGateway } from '@/server/core/llm/routing/llmGateway';
import { handleKeyRateLimited, handleKeyDisabled, handleKeySuccess, getAvailableApiKeys } from '@/server/services/apiKeyPool';
import { getFallbackChainForTask, TASK_MODEL_FALLBACK_CHAINS } from '@/config/modelTiering';
import { getModelsForApiKeyAndTask } from '@/server/services/modelSelector';
import * as dbService from '@/src/db/dbService';
import * as liveStream from '@/server/core/state/serverState';
import { logger } from '@/server/core/utils/logger';
import * as geminiGateway from '@/server/core/llm/geminiGateway';
import { executeAiTask } from '@/server/services/aiRouter';
import { GoogleGenAI } from '@google/genai';

vi.mock('@/src/db/dbService', () => ({
  dbGetApiKeys: vi.fn().mockResolvedValue([]),
  dbSaveApiKeys: vi.fn().mockResolvedValue(true),
  dbAddApiKeyLog: vi.fn().mockResolvedValue(true),
  dbGetModelPriorities: vi.fn().mockResolvedValue(null),
  safeSave: vi.fn().mockResolvedValue(true),
  safeGet: vi.fn().mockResolvedValue([]),
}));

vi.mock('@google/genai', () => {
  const mockGenerateContent = vi.fn().mockResolvedValue({
    text: 'Fallback degraded output text',
  });
  class MockGoogleGenAI {
    models = {
      generateContent: mockGenerateContent,
    };
  }
  return {
    GoogleGenAI: MockGoogleGenAI,
  };
});

describe('Unit Test: LLM Gateway Key State Unification & Regression Suite', () => {
  const TEST_RAW_KEY = 'AIzaSyTest_Consistency_Key_ABCDEF1234567890';
  const TEST_KEY_ID = 'key_primary_admin_01';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  // TEST 1: Test konsistensi key-space
  it('1. should synchronize key cooldown across key-spaces so raw key is marked in cooldown and excluded from candidates', async () => {
    const mockDbKeys = [
      {
        id: TEST_KEY_ID,
        key: TEST_RAW_KEY,
        status: 'active',
        daily_limit: 1000,
        rpm_limit: 15,
        verifiedByAdmin: true,
        alias: 'Admin Primary Key',
      },
    ];

    vi.mocked(dbService.dbGetApiKeys).mockResolvedValue(mockDbKeys as any);

    const gateway = LLMGateway.getInstance();
    // Initially key is not in cooldown
    expect(gateway.isKeyInCooldown(TEST_RAW_KEY)).toBe(false);

    // Rate-limit the key using apiKeyPool with Firestore document ID
    await handleKeyRateLimited(TEST_KEY_ID, 60000);

    // Both raw key and key ID must be recognized in cooldown in LLMGateway
    expect(gateway.isKeyInCooldown(TEST_RAW_KEY)).toBe(true);
    expect(gateway.isKeyInCooldown(TEST_KEY_ID)).toBe(true);

    // The key should NOT be returned in available candidate list
    const candidates = await gateway.getAvailableKeyCandidates();
    const candidateKeys = candidates.map((c) => c.key);
    expect(candidateKeys).not.toContain(TEST_RAW_KEY);
  });

  // TEST 2: Test field-shape
  it('2. should maintain strictly conforming KeyHealthState field shape without undefined/NaN', () => {
    const gateway = LLMGateway.getInstance();
    const testKey = 'AIzaSyFieldShapeTestKey_9876543210';

    // 2a. markKeyCooldown
    gateway.markKeyCooldown(testKey, 120000, '429 Rate Limit Exceeded');
    const state = (gateway as any).keyHealthMap.get(testKey);

    expect(state).toBeDefined();
    expect(state.status).toBe('cooldown');
    expect(typeof state.consecutiveErrors).toBe('number');
    expect(state.consecutiveErrors).toBe(1);
    expect(typeof state.totalErrors).toBe('number');
    expect(state.totalErrors).toBe(1);
    expect(typeof state.activeRequests).toBe('number');
    expect(state.activeRequests).toBe(0);
    expect(typeof state.averageLatencyMs).toBe('number');
    expect(state.averageLatencyMs).toBe(200);
    expect(state.cooldownUntil).toBeGreaterThan(Date.now());
    expect(state.lastErrorReason).toBe('429 Rate Limit Exceeded');

    // Verify non-existent / legacy fields are not present
    expect((state as any).consecutiveFailures).toBeUndefined();
    expect((state as any).healthScore).toBeUndefined();
    expect((state as any).successCount).toBeUndefined();
    expect((state as any).lastTestedLatencyMs).toBeUndefined();

    // 2b. recordKeySuccess
    gateway.recordKeySuccess(testKey, 180);
    expect(state.consecutiveErrors).toBe(0);
    expect(state.totalRequests).toBeGreaterThanOrEqual(2);
    expect(Number.isNaN(state.averageLatencyMs)).toBe(false);

    // 2c. markKeyDisabled
    gateway.markKeyDisabled(testKey, '401 Invalid Key');
    expect(state.status).toBe('revoked');
    expect(state.lastErrorReason).toBe('401 Invalid Key');
  });

  // TEST 3: Test tiering per-task
  it('3. should return task-specific fallback chains from TASK_MODEL_FALLBACK_CHAINS even with prefix', () => {
    // 3a. viral_product_analysis
    const chainViral = getFallbackChainForTask('viral_product_analysis');
    expect(chainViral).toEqual(TASK_MODEL_FALLBACK_CHAINS['viral_product_analysis']);
    expect(chainViral[0]).toBe('gemini-3.8-flash');

    // 3b. photo_prompt
    const chainPhoto = getFallbackChainForTask('photo_prompt');
    expect(chainPhoto).toEqual(TASK_MODEL_FALLBACK_CHAINS['photo_prompt']);

    // 3c. video_analysis
    const chainVideo = getFallbackChainForTask('video_analysis');
    expect(chainVideo).toEqual(TASK_MODEL_FALLBACK_CHAINS['video_analysis']);

    // 3d. Prefixed versions (Defense-in-depth from Task 2)
    const chainPrefixedVideo = getFallbackChainForTask('video_viral_product_analysis' as any);
    expect(chainPrefixedVideo).toEqual(TASK_MODEL_FALLBACK_CHAINS['viral_product_analysis']);

    const chainPrefixedPhoto = getFallbackChainForTask('photo_photo_prompt' as any);
    expect(chainPrefixedPhoto).toEqual(TASK_MODEL_FALLBACK_CHAINS['photo_prompt']);
  });

  // TEST 4: Test admin priority precedence
  it('4. should strictly prioritize custom admin model priorities over hardcoded defaults', async () => {
    const customAdminPriorities = {
      video: ['gemini-3.7-flash', 'gemini-3.8-flash', 'gemini-3.6-flash'],
      text: ['gemini-3.5-flash', 'gemini-3.1-flash-lite'],
      image: ['gemini-3.8-flash'],
    };

    vi.mocked(dbService.dbGetModelPriorities).mockResolvedValue(customAdminPriorities as any);

    const models = await getModelsForApiKeyAndTask('any_key_id', 'video_analysis');
    // Must match customAdminPriorities.video
    expect(models.slice(0, 3)).toEqual(['gemini-3.7-flash', 'gemini-3.8-flash', 'gemini-3.6-flash']);
  });

  // TEST 5: Test silent-fallback jadi visible
  it('5. should log error and broadcast live event when primary LLM gateway fails before fallback', async () => {
    const errorSpy = vi.spyOn(logger, 'error');
    const broadcastSpy = vi.spyOn(liveStream, 'broadcastLiveEvent');

    // Mock primary gateway to throw
    vi.spyOn(geminiGateway, 'callGeminiWithFallback').mockRejectedValue(
      new Error('Simulated primary gateway 503 outage')
    );

    // Mock available keys for priority 2 fallback
    const fallbackKey = {
      id: 'mock_key_01',
      key: 'AIzaSyTest_Fallback_Key_1234567890',
      status: 'active',
      priority: 1,
      rpm_limit: 60,
      tpm_limit: 1000000,
      daily_limit: 1500,
      alias: 'Fallback Key',
    };
    vi.mocked(dbService.dbGetApiKeys).mockResolvedValue([fallbackKey as any]);

    const result = await executeAiTask({
      taskType: 'viral_product_analysis',
      contents: 'Analyze this product',
    });

    // Verify logger.error was called with primary gateway failure details
    expect(errorSpy).toHaveBeenCalledWith(
      expect.stringContaining('[aiRouter] Primary LLM Gateway failed')
    );

    // Verify broadcastLiveEvent was emitted with type 'gateway_degraded_fallback'
    expect(broadcastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'gateway_degraded_fallback',
        taskType: 'viral_product_analysis',
      })
    );

    expect(result.text).toBe('Fallback degraded output text');
  });
});
