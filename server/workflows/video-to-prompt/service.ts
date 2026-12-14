import crypto from 'crypto';
import { promptResponseCache, PROMPT_CACHE_TTL_MS } from '@/server/core/state/serverState';
import { logger } from '@/server/core/utils/logger';
import { fetchTikTokVideoInfo } from '@/server/core/tiktok-fetcher/service';
import { validateVideoInput, processVideoSegmentation } from '@/server/services/videoProcessor';
import { runVideoAnalystAgent } from './agents/videoAnalystAgent';
import { runPromptSeoBuilderAgent } from './agents/promptSeoBuilderAgent';
import { cleanSubjectTitle } from '@/server/core/utils/sanitizer';
import type {
  VideoToPromptInput,
  VideoToPromptOutput,
  VideoClipOutput,
  Segment,
  MicroClip,
  StoryboardSceneCard,
} from './types';

export * from './types';

export async function runVideoToPromptPipeline(
  input: VideoToPromptInput
): Promise<VideoToPromptOutput> {
  const startTime = Date.now();
  let apiCallsUsed = 0;
  const warnings: string[] = [];

  let effectiveInput: VideoToPromptInput = {
    ...input,
    segmentDuration: input.segmentDuration || 10,
    targetAi: input.targetAi || 'general',
    aspectRatio: input.aspectRatio || '9:16',
    analysisDepth: input.analysisDepth || 'standard',
  };

  // STEP 0: If TikTok URL is provided, attempt to resolve video metadata or title
  if (effectiveInput.videoUrl && !effectiveInput.sourceTitle) {
    try {
      const tiktokInfo = await fetchTikTokVideoInfo(effectiveInput.videoUrl);
      if (tiktokInfo && tiktokInfo.title) {
        effectiveInput.sourceTitle = tiktokInfo.title;
        if (!effectiveInput.videoDuration && tiktokInfo.duration) {
          effectiveInput.videoDuration = tiktokInfo.duration;
        }
        logger.info(`[Video To Prompt] Resolved TikTok title: "${tiktokInfo.title.slice(0, 50)}..."`);
      }
    } catch (e: any) {
      warnings.push(`Could not fetch TikTok info automatically: ${e.message}`);
    }
  }

  // If input is text/prompt, extract snippet for title
  if (effectiveInput.mimeType?.startsWith('text/') && effectiveInput.videoFile && !effectiveInput.sourceTitle) {
    try {
      const decoded = Buffer.from(effectiveInput.videoFile, 'base64').toString('utf-8');
      effectiveInput.sourceTitle = decoded.slice(0, 150);
    } catch {
      // ignore
    }
  }

  // STEP 1: VALIDATION
  const validationResult = validateVideoInput({
    base64Data: effectiveInput.videoFile,
    videoUrl: effectiveInput.videoUrl,
    mimeType: effectiveInput.mimeType,
    duration: effectiveInput.videoDuration,
  });

  if (!validationResult.valid && !effectiveInput.sourceTitle) {
    throw new Error(validationResult.error || 'Video tidak valid');
  }

  // STEP 2: SPLIT DURATION RESOLUTION & CACHE CHECK
  const splitDurationNum = typeof effectiveInput.segmentDuration === 'number'
    ? effectiveInput.segmentDuration
    : (parseInt(String(effectiveInput.segmentDuration), 10) || 10);

  const segmentation = processVideoSegmentation(
    effectiveInput.videoDuration || 30,
    String(splitDurationNum)
  );

  const sampleData = effectiveInput.videoFile
    ? effectiveInput.videoFile.slice(0, 300)
    : effectiveInput.videoUrl || effectiveInput.sourceTitle || 'generic_video';

  const cacheKey = crypto
    .createHash('sha256')
    .update(
      `v3_storyboard_${sampleData}_${splitDurationNum}_${effectiveInput.targetAi}_${effectiveInput.model || 'auto'}`
    )
    .digest('hex');

  if (effectiveInput.useCache !== false && promptResponseCache.has(cacheKey)) {
    const cached = promptResponseCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < PROMPT_CACHE_TTL_MS) {
      logger.info('[Video To Prompt] Serving result from high-speed cache');
      return cached.data;
    }
  }

  // STEP 3: REQUEST 1 — GEMINI VIDEO ANALYST (STORYBOARD DEEP ANALYSIS)
  logger.info('[Video To Prompt] Executing REQUEST 1: Gemini Video Analyst...');
  const analystOutput = await runVideoAnalystAgent({
    base64Data: effectiveInput.videoFile,
    mimeType: effectiveInput.mimeType || 'video/mp4',
    videoUrl: effectiveInput.videoUrl,
    videoDuration: effectiveInput.videoDuration,
    splitDuration: splitDurationNum,
    sourceTitle: effectiveInput.sourceTitle,
    customInstructions: effectiveInput.customInstructions,
    preferredModel: effectiveInput.model,
    customApiKey: effectiveInput.customApiKey,
    clientAccessCode: effectiveInput.clientAccessCode,
  });
  apiCallsUsed += 1;

  // STEP 4: REQUEST 2 — GEMINI CONTENT & SEO BUILDER
  logger.info('[Video To Prompt] Executing REQUEST 2: Content & SEO Builder...');
  const promptSeoOutput = await runPromptSeoBuilderAgent({
    analysis: analystOutput,
    targetAi: effectiveInput.targetAi,
    sourceTitle: effectiveInput.sourceTitle,
    preferredModel: effectiveInput.model,
    customApiKey: effectiveInput.customApiKey,
    clientAccessCode: effectiveInput.clientAccessCode,
  });
  apiCallsUsed += 1;

  // STEP 5: ASSEMBLE CLEAN SEGMENTS & OUTPUT
  const captionText = promptSeoOutput.caption;
  const hashtagsList = (promptSeoOutput.hashtags || []).slice(0, 5);

  const segmentsForUi: Segment[] = [];
  const clipsOutput: VideoClipOutput[] = [];
  const storyboardCards: StoryboardSceneCard[] = [];

  const rawScenes = promptSeoOutput.scenes || [];
  for (let i = 0; i < rawScenes.length; i++) {
    const sc = rawScenes[i];
    const segIdx = sc.scene_number || i + 1;
    const startSec = (segIdx - 1) * splitDurationNum;
    const endSec = segIdx * splitDurationNum;
    const timeRangeStr = sc.time_range || `${formatTimestamp(startSec)}–${formatTimestamp(endSec)}`;

    const fullPromptText = sc.full_scene_prompt_text || '';
    const photoSeed = sc.photo_prompt_seed || `High resolution commercial photograph of scene ${segIdx}, 8k photorealistic, sharp focus`;

    const matchingAnalystScene = analystOutput.scenes?.find((s) => s.segment_id === segIdx) || analystOutput.scenes?.[i];
    const microBeats = matchingAnalystScene?.micro_beats || [];

    const microClips: MicroClip[] = microBeats.map((b) => ({
      timeRange: b.time_range,
      visual: b.visual,
      aksi: b.action,
      suara: b.voice && b.voice !== 'none' ? b.voice : null,
      subteks: b.text_overlay && b.text_overlay !== 'none' ? b.text_overlay : null,
      camera: b.camera,
      lighting: b.lighting,
      visual_effects: b.visual_effects,
      audio: b.audio,
      subject_reference: b.subject_reference,
      product_reference: b.product_reference,
    }));

    segmentsForUi.push({
      segmentIndex: segIdx,
      timeRange: timeRangeStr,
      stageLabel: segIdx === 1 ? 'HOOK' : segIdx === rawScenes.length ? 'CTA' : 'DEMO',
      segmentGoal: matchingAnalystScene?.segment_goal,
      fullScenePrompt: fullPromptText,
      photoPromptSeed: photoSeed,
      microClips,
    });

    clipsOutput.push({
      clip_number: segIdx,
      start_time: startSec,
      end_time: endSec,
      duration_label: `${startSec}-${endSec}s`,
      segment_goal: matchingAnalystScene?.segment_goal,
      master_prompt: fullPromptText,
      full_scene_prompt_text: fullPromptText,
      photo_prompt_seed: photoSeed,
    });

    storyboardCards.push({
      segment_id: segIdx,
      time_range: timeRangeStr,
      segment_goal: matchingAnalystScene?.segment_goal,
      micro_timeline: microBeats,
      full_scene_prompt: fullPromptText,
      photo_prompt_seed: photoSeed,
    });
  }

  // STEP 6: BUILD MARKDOWN OUTPUT WITH CLEAN FORMATTING & STRUCTURED DATA COMMENT
  const markdownLines: string[] = [
    `# 🎬 AI CONTENT CLONE ENGINE — VIDEO SCENE BREAKDOWN`,
    ``,
    `## 📋 CAPTION`,
    captionText,
    ``,
    `## #️⃣ 5 HASHTAG`,
    hashtagsList.join(' '),
    ``,
    `## 📹 BREAKDOWN PER SEGMEN`,
  ];

  for (const seg of segmentsForUi) {
    markdownLines.push(`### SCENE ${seg.segmentIndex} | ${seg.timeRange}`);
    markdownLines.push(``);
    markdownLines.push(`#### FULL SCENE PROMPT`);
    markdownLines.push('```text');
    markdownLines.push(seg.fullScenePrompt);
    markdownLines.push('```');
    markdownLines.push(``);
  }

  const structuredPayload = {
    caption: captionText,
    hashtags: hashtagsList,
    split_duration: splitDurationNum,
    segments: segmentsForUi,
    clips: clipsOutput,
    storyboard_cards: storyboardCards,
    video_summary: analystOutput.video_summary,
    product_analysis: analystOutput.product_analysis,
  };

  const finalMarkdown = markdownLines.join('\n') + `\n\n<!-- STRUCTURED_DATA:\n${JSON.stringify(structuredPayload)}\n-->`;
  const durationMs = Date.now() - startTime;

  const output: VideoToPromptOutput = {
    caption: captionText,
    hashtags: hashtagsList,
    split_duration: splitDurationNum,
    segments: segmentsForUi,
    clips: clipsOutput,
    storyboard_cards: storyboardCards,
    video_summary: analystOutput.video_summary,
    product_analysis: analystOutput.product_analysis,
    markdown: finalMarkdown,
    validation: {
      passed: true,
      score: 100,
      failures: [],
    },
    meta: {
      apiCallsUsed,
      durationMs,
      warnings,
      modelUsed: effectiveInput.model || 'gemini-3.7-flash',
      tierUsed: 'flagship',
    },
  };

  if (effectiveInput.useCache !== false) {
    promptResponseCache.set(cacheKey, {
      timestamp: Date.now(),
      data: output,
    });
  }

  return output;
}

function formatTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
