import { describe, it, expect, vi } from 'vitest';
import { runVideoToPromptPipeline } from '@/server/workflows/video-to-prompt/service';

// Mock the AI router so no real API calls are executed during unit test
vi.mock('@/server/services/aiRouter', () => ({
  executeAiTask: vi.fn().mockImplementation(async (opts) => {
    // Check if it's Request 1 (Video Analyst) or Request 2 (Prompt SEO Builder)
    if (opts.taskType === 'video_analysis') {
      return {
        text: JSON.stringify({
          video_overview: {
            platform_style: 'short-form vertical video',
            main_theme: 'fashion product showcase',
            overall_style: 'clean commercial aesthetic',
            product_or_subject: 'Termos Stainless Steel 24 Jam',
          },
          split_duration_seconds: 10,
          total_duration_seconds: 15,
          segments: [
            {
              segment_id: 1,
              time_range: '00:00-00:10',
              segment_goal: 'Hook / Opening showcase',
              subject_references: ['lifestyle presenter reference', 'casual modern outfit'],
              product_references: ['insulated tumbler reference'],
              micro_timeline: [
                {
                  time_range: '00:00-00:02',
                  visual: 'Close up of Termos Stainless Steel',
                  subject_reference: ['lifestyle presenter reference'],
                  product_reference: ['insulated tumbler reference'],
                  action: 'Pouring hot water into tumbler',
                  location: 'Modern kitchen studio',
                  camera: 'Medium close-up, slow dolly in',
                  lighting: 'Soft diffused natural light',
                  text_overlay: 'Tahan Panas 24 Jam',
                  audio: {
                    dialogue: 'Air tetap panas seharian!',
                    sfx: 'Pouring water sound',
                    ambient: 'Quiet studio atmosphere',
                  },
                },
              ],
            },
          ],
        }),
        modelUsed: 'gemini-3.7-flash',
      };
    }

    // Request 2 (Prompt SEO Builder)
    return {
      text: JSON.stringify({
        seo: {
          caption: 'Pernah kepikiran termos sekeren dan tahan panas 24 jam seperti ini? Cek selengkapnya sekarang!',
          hashtags: ['#TermosStainless', '#BotolMinum', '#ReviewProduk', '#RekomendasiProduk', '#DailyInspo'],
          keywords: ['termos stainless steel', 'botol minum tahan panas'],
        },
        cards: [
          {
            segment_id: 1,
            time_range: '00:00-00:10',
            segment_goal: 'Hook / Opening showcase',
            subject_references: ['lifestyle presenter reference', 'casual modern outfit'],
            product_references: ['insulated tumbler reference'],
            full_scene_prompt: 'A cinematic commercial shot of Termos Stainless Steel on a modern kitchen counter, soft daylight, 8k resolution, photorealistic.',
            visual_prompt: 'Close up of Termos Stainless Steel on counter',
            action_prompt: 'Pouring hot steaming water into tumbler',
            camera_prompt: 'Medium close-up, slow dolly in',
            lighting_prompt: 'Soft natural daylight',
            micro_timeline: [
              {
                time_range: '00:00-00:02',
                visual: 'Close up of Termos Stainless Steel',
                subject_reference: ['lifestyle presenter reference'],
                product_reference: ['insulated tumbler reference'],
                action: 'Pouring hot water into tumbler',
                location: 'Modern kitchen studio',
                camera: 'Medium close-up, slow dolly in',
                lighting: 'Soft diffused natural light',
                text_overlay: 'Tahan Panas 24 Jam',
                audio: {
                  dialogue: 'Air tetap panas seharian!',
                  sfx: 'Pouring water sound',
                  ambient: 'Quiet studio atmosphere',
                },
              },
            ],
          },
        ],
      }),
      modelUsed: 'gemini-3.7-flash',
    };
  }),
}));

describe('Video To Prompt 2-Step Storyboard Pipeline', () => {
  it('should successfully execute 2-step pipeline and return structured storyboard output', async () => {
    const result = await runVideoToPromptPipeline({
      videoFile: 'dGVzdF92aWRlb19jb250ZW50', // base64
      mimeType: 'video/mp4',
      videoDuration: 15,
      segmentDuration: 10,
      sourceTitle: 'Termos Stainless Steel 24 Jam',
      useCache: false,
    });

    expect(result).toBeDefined();
    expect(result.caption).toBeDefined();
    expect(result.hashtags).toBeInstanceOf(Array);
    expect(result.hashtags!.length).toBe(5);
    expect(result.seo).toBeDefined();
    expect(result.seo?.keywords).toBeInstanceOf(Array);
    expect(result.storyboard_cards).toBeInstanceOf(Array);
    expect(result.storyboard_cards!.length).toBeGreaterThanOrEqual(1);
    expect(result.storyboard_cards![0].subject_references).toBeDefined();
    expect(result.storyboard_cards![0].product_references).toBeDefined();
    expect(result.storyboard_cards![0].full_scene_prompt).toBeDefined();
    expect(result.clips).toBeInstanceOf(Array);
    expect(result.segments).toBeInstanceOf(Array);
    expect(result.masterPrompt).toBeDefined();
  });
});
