import { getAiModelsForTask } from '@/server/database/aiModels';
import { logger } from '@/server/core/utils/logger';
import { dbGetModelPriorities } from '@/src/db/dbService';
import { normalizeGeminiModel } from '@/server/core/llm/routing/modelRouter';

export const TASK_MODEL_HIERARCHY: Record<string, string[]> = {
  video_analysis: [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
  ],
  photo_storyboard: [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
  ],
  photo_prompt: [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
  ],
  content_generation: [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
  ],
  script_generation: [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
  ],
  viral_product_analysis: [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
  ],
  adaptation_script_generation: [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
  ],
  video_prompt_seo_generation: [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
  ],
  product_intelligence: [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
  ],
  reasoning: [
    'gemini-3.1-pro-preview',
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
  ],
  simple_text: [
    'gemini-3.1-flash-lite',
    'gemini-3.5-flash-lite',
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
  ],
  general: [
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.5-flash',
    'gemini-3.5-flash-lite',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
  ],
};

/**
 * Returns prioritized model list for a given apiKey and taskType,
 * strictly honoring Admin Panel model priorities first.
 */
export async function getModelsForApiKeyAndTask(
  apiKeyId: string,
  taskType: string = 'general'
): Promise<string[]> {
  // 1. Highest Priority: Admin Dashboard Model Priorities (Single Source of Truth)
  try {
    const adminPriorities = await dbGetModelPriorities();
    if (adminPriorities) {
      const isPhotoOrImage = taskType.includes('photo') || taskType.includes('image');
      const isVideo = taskType.includes('video') || taskType.includes('product') || taskType.includes('script') || taskType.includes('adaptation');

      let targetAdminList: string[] = [];
      if (isPhotoOrImage && Array.isArray(adminPriorities.image) && adminPriorities.image.length > 0) {
        targetAdminList = adminPriorities.image;
      } else if (isVideo && Array.isArray(adminPriorities.video) && adminPriorities.video.length > 0) {
        targetAdminList = adminPriorities.video;
      } else if (Array.isArray(adminPriorities.text) && adminPriorities.text.length > 0) {
        targetAdminList = adminPriorities.text;
      }

      if (targetAdminList.length > 0) {
        return Array.from(new Set(targetAdminList.map(normalizeGeminiModel)));
      }
    }
  } catch (err) {
    logger.warn('[modelSelector] Could not load Admin model priorities:', err);
  }

  // 2. Secondary Priority: Per-key DB configuration if explicitly configured
  try {
    const configuredModels = await getAiModelsForTask(apiKeyId, taskType);
    if (configuredModels && configuredModels.length > 0) {
      return configuredModels
        .filter((m) => m.status === 'active')
        .sort((a, b) => (a.priority || 99) - (b.priority || 99))
        .map((m) => normalizeGeminiModel(m.model_name));
    }
  } catch (err) {
    logger.warn(`[modelSelector] Could not load DB models for ${apiKeyId}:`, err);
  }

  // 3. Fallback: Local Task Model Hierarchy
  return TASK_MODEL_HIERARCHY[taskType] || TASK_MODEL_HIERARCHY.general;
}
