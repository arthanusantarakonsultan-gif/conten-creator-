export interface VideoToPromptInput {
  // Input video (minimal 1)
  videoUrl?: string;
  videoFile?: string;              // base64
  mimeType?: string;
  videoDuration?: number;
  sourceTitle?: string;
  
  // Settings
  segmentDuration: 5 | 8 | 10 | 15 | "full" | number;
  targetAi: "veo" | "sora" | "runway" | "kling" | "general" | string;
  aspectRatio: "9:16" | "16:9" | "1:1" | string;
  analysisDepth: "standard" | "deep" | string;
  customInstructions?: string;

  // Key & Access context
  model?: string;
  customApiKey?: string;
  clientAccessCode?: string;
  useCache?: boolean;
}

export interface VideoAnalystBeat {
  time_range: string;              // e.g. "00:00 - 00:02" or "0–2 detik"
  visual: string;                  // Lokasi, objek utama, subjek manusia, pakaian, warna, posisi, background, komposisi
  action: string;                  // Gerakan objek, ekspresi manusia, interaksi, perubahan scene
  camera: string;                  // Shot type (close up, medium, wide, low angle) & Movement (dolly in, pan, tracking, static)
  lighting: string;                // Sumber cahaya, arah, mood
  text_overlay: string;            // Isi teks, posisi, warna, style font, timing (atau "none")
  visual_effects: string;          // Transisi, animasi, efek visual grafis (atau "none")
  voice: string;                   // Dialog manusia atau narasi suara
  audio: string;                   // Suara produk, suara lingkungan, SFX (non-musik)
  subject_reference?: string[];
  product_reference?: string[];
}

export interface VideoAnalystSegment {
  segment_id: number;
  time_range: string;              // e.g. "00:00–00:10"
  segment_goal?: string;
  micro_beats: VideoAnalystBeat[];
}

export interface VideoAnalystOutput {
  video_summary: string;
  product_analysis: {
    product_name: string;
    main_category: string;
    key_features: string[];
  };
  total_duration_seconds?: number;
  split_duration_seconds?: number;
  scenes: VideoAnalystSegment[];
}

export interface GeneratedScenePrompt {
  scene_number: number;
  time_range: string;              // e.g. "00:00–00:10"
  full_scene_prompt_text: string;  // Formatted text as specified in prompt
  photo_prompt_seed?: string;      // English visual prompt optimized for Photo Prompt Generator
  micro_beats?: VideoAnalystBeat[];
}

export interface PromptSeoBuilderOutput {
  caption: string;
  hashtags: string[];              // Exactly 5 SEO hashtags
  scenes: GeneratedScenePrompt[];
}

export interface MicroTimelineBeat extends VideoAnalystBeat {}

export interface StoryboardSceneCard {
  segment_id: number;
  time_range: string;
  segment_goal?: string;
  subject_references?: string[];
  product_references?: string[];
  micro_timeline: VideoAnalystBeat[];
  full_scene_prompt: string;
  visual_prompt?: string;
  action_prompt?: string;
  camera_prompt?: string;
  lighting_prompt?: string;
  audio_cue_prompt?: string;
  photo_prompt_seed?: string;
}

export interface MicroClip {
  timeRange: string;               // "0–2 detik"
  visual: string;
  aksi: string;
  suara: string | null;            // Voice over atau dialog
  subteks: string | null;          // Text overlay
  camera?: string;
  lighting?: string;
  visual_effects?: string;
  audio?: string;
  subject_reference?: string[];
  product_reference?: string[];
}

export interface Segment {
  segmentIndex: number;
  timeRange: string;               // "00:00–00:10"
  stageLabel?: string;
  segmentGoal?: string;
  subjectReferences?: string[];
  productReferences?: string[];
  masterPrompt?: string;
  fullScenePrompt: string;
  photoPromptSeed?: string;
  visualPrompt?: string;
  actionPrompt?: string;
  microClips?: MicroClip[];
}

export interface VideoClipOutput {
  clip_number: number;
  start_time: number;
  end_time: number;
  duration_label?: string;
  segment_goal?: string;
  master_prompt: string;
  full_scene_prompt_text?: string;
  photo_prompt_seed?: string;
  scenes?: any[];
}

export interface VideoToPromptOutput {
  caption: string;
  hashtags: string[];              // 5 Hashtags
  split_duration: number | string;
  segments: Segment[];
  clips?: VideoClipOutput[];
  storyboard_cards?: StoryboardSceneCard[];
  video_summary?: string;
  product_analysis?: {
    product_name: string;
    main_category: string;
    key_features: string[];
  };
  markdown: string;
  validation: {
    passed: boolean;
    score: number;
    failures: string[];
  };
  meta: {
    apiCallsUsed: number;
    durationMs: number;
    warnings: string[];
    modelUsed?: string;
    tierUsed?: string;
  };
}
