import { sanitizeMarkdown } from '@/server/workflows/shared/sanitizer';
import { recordExecutionAndUpgrade } from '@/server/core/state/serverState';
import { logger } from '@/server/core/utils/logger';
import { GenerateTikTokShopIdeasOptions } from './types';
import { enrichProductLink } from './agents/link-enricher';
import { runProductIntelligenceAgent } from '@/server/agents/productIntelligenceAgent';
import { runContentStrategyAgent } from '@/server/agents/contentStrategyAgent';
import { runVideoPromptSeoAgent } from '@/server/agents/videoPromptSeoAgent';
import { ProductVideoQualityControlService } from '@/server/services/productVideoQualityControl.service';

export * from './types';

/**
 * AI PRODUCT COMMERCIAL GENERATOR Pipeline
 * Runs 3 core agents:
 * 1. Product Intelligence Agent (CALL 1)
 * 2. Content Strategy + Script Agent (CALL 2)
 * 3. Video Prompt + SEO Agent (CALL 3)
 * Followed by Deterministic Quality Control & Refinement.
 */
export async function generateTikTokShopIdeasService(options: GenerateTikTokShopIdeasOptions) {
  const {
    shopUrl = '',
    productDetails = '',
    numIdeas = 1,
    totalDuration = '60',
    promptSplitSec = '10',
    targetAI = 'GENERAL',
    referenceImageBase64 = '',
    referenceImageMimeType = '',
    model,
    enableGrounding,
    customApiKey,
    clientAccessCode,
    onProgress,
  } = options as any;

  const trimmedShopUrl = typeof shopUrl === 'string' ? shopUrl.trim() : '';

  if (!trimmedShopUrl && !referenceImageBase64 && !productDetails) {
    throw new Error('Informasi produk wajib diisi (Link Toko, Detail Teks, atau Foto Produk).');
  }

  const totalDurationSeconds = Math.max(10, parseInt(totalDuration, 10) || 60);

  let splitSeconds = 10;
  if (promptSplitSec === '5' || promptSplitSec === '4') splitSeconds = 5;
  else if (promptSplitSec === '8' || promptSplitSec === '6') splitSeconds = 8;
  else if (promptSplitSec === '10') splitSeconds = 10;
  else if (promptSplitSec === '15') splitSeconds = 15;
  else if (promptSplitSec === 'full') splitSeconds = totalDurationSeconds;
  else splitSeconds = Math.max(5, parseInt(promptSplitSec, 10) || 10);

  logger.info(`[ProductToVideo] Starting AI Product Commercial Generator (${totalDurationSeconds}s, split: ${splitSeconds}s)...`);

  if (onProgress) onProgress(10);

  // Link enrichment (lightweight web fetch if URL provided)
  let enrichedInfo = '';
  let enrichedProductName = '';
  if (trimmedShopUrl) {
    try {
      const linkData = await enrichProductLink({ shopUrl: trimmedShopUrl });
      enrichedInfo = linkData.enrichedInfo || '';
      enrichedProductName = linkData.enrichedProductName || '';
    } catch (e: any) {
      logger.warn(`[ProductToVideo] Link enrichment skipped or failed: ${e.message}`);
    }
  }

  if (onProgress) onProgress(25);

  // =========================================================================
  // CALL 1: PRODUCT INTELLIGENCE AGENT (Agent 1)
  // =========================================================================
  logger.info('[ProductToVideo] Executing Call 1: Product Intelligence Agent...');
  const productIntelligence = await runProductIntelligenceAgent({
    productName: enrichedProductName || productDetails.slice(0, 80) || 'Produk Komersial',
    productDescription: `${productDetails}\n${enrichedInfo}`,
    productUrl: trimmedShopUrl,
    marketplaceData: enrichedInfo,
    referenceImageBase64,
    referenceImageMimeType,
    preferredModel: model,
    enableGrounding: Boolean(enableGrounding),
    customApiKey,
    clientAccessCode,
  });

  if (onProgress) onProgress(50);

  // =========================================================================
  // CALL 2: CONTENT STRATEGY & SCRIPT AGENT (Agent 2)
  // =========================================================================
  logger.info('[ProductToVideo] Executing Call 2: Content Strategy & Script Agent...');
  const contentStrategy = await runContentStrategyAgent({
    productIntelligence,
    totalDurationSeconds,
    preferredModel: model,
    customApiKey,
    clientAccessCode,
  });

  if (onProgress) onProgress(75);

  // =========================================================================
  // CALL 3: VIDEO PROMPT + SEO AGENT (Agent 3)
  // =========================================================================
  logger.info('[ProductToVideo] Executing Call 3: Video Prompt & SEO Agent...');
  const rawVideoPromptSeo = await runVideoPromptSeoAgent({
    productIntelligence,
    contentStrategy,
    totalDurationSeconds,
    splitDurationSeconds: splitSeconds,
    targetAI: targetAI || 'GENERAL',
    referenceImageBase64,
    referenceImageMimeType,
    preferredModel: model,
    customApiKey,
    clientAccessCode,
  });

  if (onProgress) onProgress(90);

  // =========================================================================
  // QUALITY CONTROL & REFINEMENT SERVICE (Deterministic, 0 AI calls)
  // =========================================================================
  logger.info('[ProductToVideo] Running Product Video Quality Control & Refinement...');
  const { score: qualityScore, refinedOutput: videoPromptSeo } =
    ProductVideoQualityControlService.evaluateAndRefine(
      productIntelligence,
      contentStrategy,
      rawVideoPromptSeo,
      Boolean(referenceImageBase64)
    );

  if (onProgress) onProgress(98);

  // =========================================================================
  // COMPOSE FULL FORMATTED MARKDOWN & STRUCTURED PAYLOAD
  // =========================================================================
  const pId = productIntelligence?.product_identity || ({} as any);
  const pFb = productIntelligence?.features_and_benefits || ({} as any);
  const pAud = (productIntelligence as any)?.audience_profile || (productIntelligence as any)?.buyer_psychology || ({} as any);
  const pSeo = productIntelligence?.seo_keywords || ({} as any);

  const cFormula = typeof contentStrategy?.content_formula === 'object'
    ? (contentStrategy.content_formula as any)?.formula || 'Problem-Solution'
    : contentStrategy?.content_formula || 'Problem-Solution';

  const cFormulaRationale = typeof contentStrategy?.content_formula === 'object'
    ? (contentStrategy.content_formula as any)?.reason || ''
    : contentStrategy?.formula_rationale || '';

  const cHook = (contentStrategy as any)?.hook || {
    category: 'Curiosity / Problem Hook',
    hook_text: (contentStrategy as any)?.retention_intelligence?.hook || 'Capek sama cara lama yang ribet?',
    visual_hook: 'Dynamic macro close-up shot of product',
  };

  const cScript = (contentStrategy as any)?.script || {
    audio_mood: 'Energetic, modern, and inspiring upbeat rhythm',
    full_voice_over: (contentStrategy as any)?.retention_intelligence?.hook || 'Solusi praktis terbaik untuk Anda.',
    cta: 'Dapatkan produk originalnya di keranjang sekarang!',
  };

  const prodName = pId.name || 'PRODUK KOMERSIAL';
  const prodCategory = pId.category || 'General E-Commerce';
  const prodBrand = pId.brand || 'Original Brand';
  const prodMaterial = pId.material || 'Premium Quality';
  const prodColor = pId.color || 'Aesthetic Finish';
  const prodShape = pId.shape || 'Compact & Ergonomic';
  const prodSizeOrTexture = pId.size || pId.texture || 'Standard';
  const sellingAngle = productIntelligence?.selling_angle || 'Solusi praktis dan berkualitas tinggi';

  const featuresList = Array.isArray(pFb.features) && pFb.features.length > 0
    ? pFb.features.map((f: string) => `- ${f}`)
    : ['- Desain fungsional dan material tahan lama'];

  const benefitsList = Array.isArray(pFb.benefits) && pFb.benefits.length > 0
    ? pFb.benefits.map((b: string) => `- ${b}`)
    : ['- Mempermudah aktivitas harian secara signifikan'];

  const targetGender = pAud.gender || pAud.audience || 'Pria & Wanita (Semua Kalangan)';
  const targetAge = pAud.age_range || '18 - 45 Tahun';
  const targetLifestyle = pAud.lifestyle || pAud.desire || 'Modern, praktis, dan produktif';
  const targetNeeds = pAud.core_needs || pAud.desire || 'Solusi efisien dan dapat diandalkan';
  const targetPainPoints = Array.isArray(pAud.pain_points)
    ? pAud.pain_points.join('; ')
    : pAud.pain_point || pAud.objection || 'Frustrasi dengan produk lama yang tidak efisien';
  const targetMotivation = pAud.buying_motivation || pAud.purchase_trigger || 'Meningkatkan kenyamanan dan efisiensi';

  const seoPrimary = pSeo.primary || prodName;
  const seoSecondary = pSeo.secondary || prodCategory;
  const seoIntent = pSeo.search_intent || pSeo.buying_intent || 'High Commercial Intent';
  const seoProblem = pSeo.problem_keyword || pSeo.problem || 'Solusi harian praktis';
  const seoAudience = pSeo.audience_keyword || pSeo.category || prodCategory;

  const masterPrompt = videoPromptSeo?.master_video_prompt || `Ultra realistic 8K commercial product advertisement video of ${prodName}. Subject: ${prodName} in ${prodColor} finish, ${prodMaterial} material. Environment: modern aesthetic studio. Action: elegant product demonstration. Camera: cinematic orbital push-in. Lens: 35mm f/1.8. Lighting: commercial studio soft light. Audio: tactile foley cues. Quality: photorealistic 8K UHD.`;
  const negativePrompt = videoPromptSeo?.negative_prompt || 'blurry, low quality, deformed, distorted, watermark, amateur footage';

  const clipsArray: any[] = Array.isArray(videoPromptSeo?.clips) && videoPromptSeo.clips.length > 0
    ? videoPromptSeo.clips
    : Array.isArray((videoPromptSeo as any)?.micro_scene_breakdown) && (videoPromptSeo as any).micro_scene_breakdown.length > 0
    ? (videoPromptSeo as any).micro_scene_breakdown
    : [
        {
          clip_number: 1,
          duration: '0-10s',
          stage_label: 'HOOK',
          visual: `Dynamic close-up shot of ${prodName}`,
          action: `Demonstrating key visual appeal of ${prodName}`,
          camera: 'Medium Close-up Tracking',
          lens: '35mm f/1.8',
          lighting: 'Soft Studio Light',
          audio: 'Crisp foley sound effect',
          text_overlay: prodName,
          voice_over: cHook.hook_text,
          prompt: `Cinematic commercial video of ${prodName}, 8K, commercial studio lighting.`,
        },
      ];

  const captionText = videoPromptSeo?.seo?.caption || (videoPromptSeo as any)?.caption_seo?.caption || `Bikin hari kamu jauh lebih praktis dengan ${prodName}! Desain ringkas, material ${prodMaterial}, dan mudah dipakai kapan saja. Cek produk originalnya di keranjang sekarang!`;
  const rawHashtags = Array.isArray(videoPromptSeo?.seo?.hashtags)
    ? videoPromptSeo.seo.hashtags
    : Array.isArray((videoPromptSeo as any)?.hashtags)
    ? (videoPromptSeo as any).hashtags
    : [`#${prodName.replace(/[^a-zA-Z0-9]/g, '')}`, `#${prodCategory.replace(/[^a-zA-Z0-9]/g, '')}`, '#RekomendasiProduk'];

  const hashtagsText = rawHashtags.join(' ');

  const markdownBlocks: string[] = [];

  markdownBlocks.push(
    `# AI PRODUCT COMMERCIAL GENERATOR: ${prodName.toUpperCase()}`,
    `**Paket Konten Video Berkonversi Tinggi (High-Converting Commercial Video Package)**\n`,
    `## 1. PRODUCT INTELLIGENCE & BUYER ANALYSIS`,
    `- **Nama Produk**: ${prodName}`,
    `- **Kategori**: ${prodCategory} | **Brand**: ${prodBrand}`,
    `- **Material & Warna**: ${prodMaterial} (${prodColor})`,
    `- **Bentuk & Ukuran**: ${prodShape}, ${prodSizeOrTexture}`,
    `- **Selling Angle**: ${sellingAngle}\n`,
    `### Fitur vs Manfaat (Features & Benefits)`,
    `**Fitur Teknis:**`,
    ...featuresList,
    `\n**Manfaat Nyata Konsumen:**`,
    ...benefitsList,
    `\n### Buyer Psychology & Target Audiens`,
    `- **Target Profil**: ${targetGender} (${targetAge}), Gaya Hidup: ${targetLifestyle}`,
    `- **Kebutuhan Utama**: ${targetNeeds}`,
    `- **Pain Points**: ${targetPainPoints}`,
    `- **Buying Motivation**: ${targetMotivation}\n`,
    `### SEO Keyword Intelligence`,
    `- **Primary Keyword**: ${seoPrimary}`,
    `- **Secondary Keyword**: ${seoSecondary}`,
    `- **Search Intent**: ${seoIntent}`,
    `- **Problem Keyword**: ${seoProblem}`,
    `- **Audience Keyword**: ${seoAudience}\n`,
    `---\n`,
    `## 2. VIRAL CONTENT STRATEGY & SCRIPT`,
    `- **Formula Konten**: ${cFormula}${cFormulaRationale ? ` (*${cFormulaRationale}*)` : ''}`,
    `- **3-Second Hook ([${(cHook.category || 'HOOK').toUpperCase()}])**:`,
    `  - **Audio/Voice Hook**: "${cHook.hook_text || ''}"`,
    `  - **Visual Hook**: ${cHook.visual_hook || ''}`,
    `- **Audio Mood**: ${cScript.audio_mood || 'Upbeat commercial rhythm'}\n`,
    `### Naskah Suara & Alur Cerita`,
    `**Voice Over Penuh:**`,
    `> ${cScript.full_voice_over || cScript.voice_over || ''}\n`,
    `**Call To Action (CTA):**`,
    `> ${cScript.cta || 'Dapatkan produk originalnya sekarang!'}\n`,
    `---\n`,
    `## 3. MASTER VIDEO PROMPT (AI VIDEO GENERATION)`,
    `\`\`\``,
    masterPrompt,
    `\`\`\``,
    `**Negative Prompt**: \`${negativePrompt}\`\n`,
    `---\n`,
    `## 4. MICRO SCENE BREAKDOWN (${clipsArray.length} KLIP)`
  );

  // Clips breakdown formatted with standard regex tags
  clipsArray.forEach((clip: any) => {
    markdownBlocks.push(
      `\n[${clip.duration || '0-10s'}] ${clip.stage_label || 'SCENE'} — HookType: ${cHook.category || 'HOOK'}`,
      `- Visual: ${clip.visual || ''}`,
      `- Aksi: ${clip.action || ''}`,
      `- Camera: ${clip.camera || ''}`,
      `- Lens: ${clip.lens || ''}`,
      `- Lighting: ${clip.lighting || ''}`,
      `- Audio: ${clip.audio || ''}`,
      `- Subteks: ${clip.text_overlay || ''}`,
      `- Voice Over: ${clip.voice_over || ''}`,
      `- Prompt: ${clip.prompt || ''}`
    );
  });

  markdownBlocks.push(
    `\n---\n`,
    `## 5. CAPTION SEO & HASHTAGS\n`,
    `### Caption`,
    captionText,
    `\n### Hashtags`,
    hashtagsText
  );

  // Structured Data payload embedded
  const structuredDataPayload = {
    product_intelligence: productIntelligence,
    content_strategy: contentStrategy,
    video_prompt_seo: videoPromptSeo,
    quality_score: qualityScore,
  };

  markdownBlocks.push(
    `\n<!-- STRUCTURED_DATA:\n${JSON.stringify(structuredDataPayload, null, 2)}\n-->`
  );

  const rawMarkdown = markdownBlocks.join('\n');
  const cleanResultText = sanitizeMarkdown(rawMarkdown);

  recordExecutionAndUpgrade('contentIdeas');

  if (onProgress) onProgress(100);

  return {
    success: true,
    result: cleanResultText,
    text: cleanResultText,
    modelUsed: model || 'Gemini 3.8/3.7 Flash Pool',
    validationScore: qualityScore.overall_score,
    structuredData: structuredDataPayload,
  };
}

export async function runTikTokShopIdeasPipeline(input: any) {
  return generateTikTokShopIdeasService({
    shopUrl: input?.shopUrl || input?.url || '',
    productDetails: input?.productDetails || '',
    numIdeas: input?.numIdeas || 1,
    totalDuration: input?.totalDuration || '60',
    promptSplitSec: input?.promptSplitSec || '10',
    targetAI: input?.targetAI || 'GENERAL',
    referenceImageBase64: input?.referenceImageBase64 || '',
    referenceImageMimeType: input?.referenceImageMimeType || '',
    model: input?.model,
    customApiKey: input?.customApiKey,
    clientAccessCode: input?.clientAccessCode,
  });
}
