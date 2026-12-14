export interface ModelQuotaSpec {
  name: string;
  rpmLimit: number;
  tpmLimit: number;
  rpdLimit: number;
  unlimited?: boolean;
}

export const MODEL_QUOTA_SPECS: Record<string, ModelQuotaSpec> = {
  // Google AI Studio Primary & Standard Production Models
  'gemini-2.5-flash': { name: 'gemini-2.5-flash', rpmLimit: 5, tpmLimit: 250000, rpdLimit: 20 },
  'gemini-2.5-flash-lite': { name: 'gemini-2.5-flash-lite', rpmLimit: 15, tpmLimit: 250000, rpdLimit: 100 },
  'gemini-2.0-flash': { name: 'gemini-2.0-flash', rpmLimit: 5, tpmLimit: 250000, rpdLimit: 20 },
  'gemini-2.0-flash-lite': { name: 'gemini-2.0-flash-lite', rpmLimit: 15, tpmLimit: 250000, rpdLimit: 100 },
  'gemini-2.5-pro': { name: 'gemini-2.5-pro', rpmLimit: 2, tpmLimit: 250000, rpdLimit: 20 },
  'gemini-1.5-flash': { name: 'gemini-1.5-flash', rpmLimit: 15, tpmLimit: 250000, rpdLimit: 20 },
  'gemini-1.5-pro': { name: 'gemini-1.5-pro', rpmLimit: 2, tpmLimit: 250000, rpdLimit: 20 },

  // Generational & Enterprise Gateway Aliases
  'gemini-3.8-flash': { name: 'gemini-3.8-flash', rpmLimit: 15, tpmLimit: 1000000, rpdLimit: 1500 },
  'gemini-3.7-flash': { name: 'gemini-3.7-flash', rpmLimit: 15, tpmLimit: 1000000, rpdLimit: 1500 },
  'gemini-3.6-flash': { name: 'gemini-3.6-flash', rpmLimit: 15, tpmLimit: 1000000, rpdLimit: 1500 },
  'gemini-3.5-flash': { name: 'gemini-3.5-flash', rpmLimit: 15, tpmLimit: 1000000, rpdLimit: 1500 },
  'gemini-3.5-flash-lite': { name: 'gemini-3.5-flash-lite', rpmLimit: 30, tpmLimit: 1000000, rpdLimit: 1500 },
  'gemini-3.1-flash-lite': { name: 'gemini-3.1-flash-lite', rpmLimit: 30, tpmLimit: 1000000, rpdLimit: 1500 },
  'gemini-3.1-pro-preview': { name: 'gemini-3.1-pro-preview', rpmLimit: 5, tpmLimit: 250000, rpdLimit: 50 },

  // Specialized Models
  'gemini-2.5-transcribe': { name: 'gemini-2.5-transcribe', rpmLimit: 5, tpmLimit: 10000, rpdLimit: 25 },
  'gemini-3.5-transcribe': { name: 'gemini-3.5-transcribe', rpmLimit: 15, tpmLimit: 500000, rpdLimit: 1500 },
  'gemini-embedding-2': { name: 'gemini-embedding-2', rpmLimit: 100, tpmLimit: 30000, rpdLimit: 1000 },
  'gemini-embedding-1': { name: 'gemini-embedding-1', rpmLimit: 100, tpmLimit: 30000, rpdLimit: 1000 },
  'embedding-2': { name: 'embedding-2', rpmLimit: 100, tpmLimit: 30000, rpdLimit: 1000 },
  'embedding-1': { name: 'embedding-1', rpmLimit: 100, tpmLimit: 30000, rpdLimit: 1000 },
  'gemma-4-26b': { name: 'gemma-4-26b', rpmLimit: 30, tpmLimit: 10000, rpdLimit: 14400 },
  'gemma-4-31b': { name: 'gemma-4-31b', rpmLimit: 30, tpmLimit: 10000, rpdLimit: 14400 },
  'antigravity': { name: 'antigravity', rpmLimit: 60, tpmLimit: 100000, rpdLimit: 100 },
};

export const GROUNDING_LIMITS = {
  searchGroundingDailyLimit: 1500,
  mapGroundingDailyLimit: 500,
};

// Hard Guardrails: Non-existent / prohibited model strings
const FORBIDDEN_MODELS = ['veo-3-unauthorized', 'nano-banana-pro-unauthorized'];

export function validateModelName(modelName: string): string {
  const normalized = (modelName || '').toLowerCase().trim();
  for (const forbidden of FORBIDDEN_MODELS) {
    if (normalized.includes(forbidden)) {
      throw new Error(`[Hard Guardrail Violation] Model '${modelName}' is strictly prohibited or unavailable in Google AI Studio pool.`);
    }
  }
  return normalized;
}

export type TaskType =
  | 'validation'
  | 'sanitation'
  | 'classification'
  | 'draft'
  | 'summarize'
  | 'bulk'
  | 'generate-final'
  | 'realtime'
  | 'stream'
  | 'transcribe'
  | 'similarity'
  | 'semantic-search'
  | 'trend-research'
  | 'product_intelligence'
  | 'viral_product_analysis'
  | 'content_generation'
  | 'script_generation'
  | 'adaptation_script_generation'
  | 'video_prompt_seo_generation'
  | 'video_analysis'
  | string;

export const TASK_MODEL_FALLBACK_CHAINS: Record<string, string[]> = {
  validation: ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'],
  sanitation: ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'],
  classification: ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'],

  draft: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.1-flash-lite'],
  summarize: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.1-flash-lite'],
  bulk: ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],

  'generate-final': ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  product_intelligence: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  content_strategy: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.1-flash-lite'],
  viral_product_analysis: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  content_generation: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  script_generation: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  adaptation_script_generation: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  video_prompt_seo_generation: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  video_prompt_seo: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  video_analysis: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  prompt_generation: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
  video_to_prompt: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  prompt_splitter: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  photo_prompt: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  'photo-prompt': ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  'generate-photo-prompt': ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.1-pro-preview'],
  identity_anchor: ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'],
  copy_refiner: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite'],
  keyword_classifier: ['gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', 'gemini-3.8-flash'],
  content_generator: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash'],
  video_dna_extractor: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash-lite'],
  segment_breakdown: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash-lite'],

  realtime: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.1-flash-lite'],
  stream: ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.1-flash-lite'],
  transcribe: ['gemini-3.5-transcribe', 'gemini-3.8-flash'],

  similarity: ['embedding-2', 'embedding-1'],
  'semantic-search': ['embedding-2', 'embedding-1'],

  'trend-research': ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash'], // with search grounding enabled
};

export function getFallbackChainForTask(taskType: TaskType): string[] {
  const normalizedTask = (taskType || 'generate-final').toLowerCase().trim();

  // Strip known tool/agent prefixes if present (e.g. video_viral_product_analysis -> viral_product_analysis)
  let cleanTask = normalizedTask;
  if (cleanTask.startsWith('video_')) {
    cleanTask = cleanTask.slice(6);
  } else if (cleanTask.startsWith('photo_')) {
    cleanTask = cleanTask.slice(6);
  }

  const chain =
    TASK_MODEL_FALLBACK_CHAINS[normalizedTask] ||
    TASK_MODEL_FALLBACK_CHAINS[cleanTask] ||
    [
      'gemini-3.8-flash',
      'gemini-3.7-flash',
      'gemini-3.6-flash',
      'gemini-3.5-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.1-flash-lite',
      'gemini-3.1-pro-preview',
    ];

  // Validate every model in chain against forbidden guardrails
  for (const m of chain) {
    validateModelName(m);
  }
  return chain;
}
