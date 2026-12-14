import { executeAiTask } from '@/server/services/aiRouter';
import { logger } from '@/server/core/utils/logger';
import { extractJsonFromText } from '@/server/core/utils/jsonParser';
import type { VideoAnalystOutput, VideoAnalystBeat, VideoAnalystSegment } from '../types';

export interface VideoAnalystInput {
  base64Data?: string;
  mimeType?: string;
  videoUrl?: string;
  videoDuration?: number;
  splitDuration: number;
  sourceTitle?: string;
  customInstructions?: string;
  preferredModel?: string;
  customApiKey?: string;
  clientAccessCode?: string;
}

const SYSTEM_INSTRUCTION = `Anda adalah "REQUEST 1: Gemini Video Analyst & Storyboard Engine" dari Tools Satset.

TUGAS UTAMA:
Fokus penuh untuk MEMBEDAH DAN MENGANALISIS VIDEO SECARA MENDALAM per timeline. Hasil Anda BUKAN prompt final, tetapi Video DNA / Storyboard Analysis terstruktur dalam format JSON murni.

PRINSIP SEGMENTASI & TIMELINE:
1. Macro Split: Bagi durasi video ke dalam segmen-segmen makro sesuai split duration yang diminta (misal per 5 detik, 10 detik, atau 15 detik).
2. Micro Timeline Beats: Di dalam setiap segmen makro (contoh: 00:00–00:10), pecah lagi menjadi micro-timeline adaptif per perubahan shot/aksi (contoh: 00:00–00:02, 00:02–00:03.8, 00:03.8–00:05.5, dst).

9 ATRIBUT OBSERVASI WAJIB PER MICRO-BEAT:
1. TIME RANGE: Rentang detik ketukan adegan (misal: "0–2 detik" atau "00:00–00:02").
2. VISUAL: Jelaskan secara detail lokasi/ruangan, objek utama, subjek manusia (penampilan, pakaian, warna), posisi objek di frame, background, dan komposisi kamera.
3. ACTION: Jelaskan gerakan objek/subjek, ekspresi wajah, interaksi tangan, demonstrasi produk, dan perubahan pose.
4. CAMERA: Shot type (close up, medium shot, wide shot, low angle, top angle, macro) & Camera movement (dolly in, pan left/right, tracking shot, handheld, static).
5. LIGHTING: Sumber cahaya (natural window light, studio softbox), arah cahaya, dan mood pencahayaan.
6. TEXT OVERLAY: WAJIB ANALISIS. Jika terdapat teks di layar: jelaskan isi teks persis, posisi teks (center top, bottom right, dll), warna, style font, dan kapan muncul. Jika tidak ada, tulis "none".
7. VISUAL EFFECT: Jelaskan efek transisi (cut, whip pan, fade), animasi teks/stiker, efek visual grafis. Jika tidak ada, tulis "none".
8. VOICE / DIALOG: Tuliskan kata-kata dialog manusia atau narasi voice over yang terdengar. Jika tidak ada suara manusia, tulis "none".
9. AUDIO: Jangan fokus pada musik latar. Fokus pada suara produk (misal: suara klik, suara busa, semprotan), suara lingkungan sekitar, dan efek suara (SFX) penting.

OUTPUT WAJIB DALAM STRICT JSON FORMAT:
{
  "video_summary": "Ringkasan alur cerita dan konteks video",
  "product_analysis": {
    "product_name": "Nama produk / objek utama yang diidentifikasi",
    "main_category": "Kategori produk (misal: Home Living / Skincare / Fashion)",
    "key_features": ["Fitur penting 1", "Fitur penting 2", "Fitur penting 3"]
  },
  "total_duration_seconds": 30,
  "split_duration_seconds": 10,
  "scenes": [
    {
      "segment_id": 1,
      "time_range": "00:00–00:10",
      "segment_goal": "Opening hook dan demonstrasi awal",
      "micro_beats": [
        {
          "time_range": "0–2 detik",
          "visual": "Di dalam toko perlengkapan rumah yang terang, seekor kucing oranye besar terbaring di lantai. Tiga wanita muda (satu mengenakan hijab hitam dan celana jeans, satu mengenakan kaus krem dan celana hitam, satu lagi mengenakan hijab biru dan kemeja kotak-kotak sambil membawa keranjang merah) sedang berkumpul dan tampak terkejut.",
          "action": "Tiga wanita menunduk menatap kucing di lantai, menunjukkan rasa penasaran dan terkejut yang besar.",
          "camera": "Medium shot, eye-level, static framing",
          "lighting": "Bright store interior ambient lighting with soft diffused ceiling lights",
          "text_overlay": "none",
          "visual_effects": "none",
          "voice": "Lihat tuh, orang-orang sampai berhenti gara-gara keset ini.",
          "audio": "Suara gumaman orang di toko dan langkah kaki",
          "subject_reference": ["3 young women in casual outfits"],
          "product_reference": ["realistic 3D cat floor mat"]
        }
      ]
    }
  ]
}`;

export async function runVideoAnalystAgent(input: VideoAnalystInput): Promise<VideoAnalystOutput> {
  logger.info(`[Video Analyst Agent - Request 1] Processing video analysis (split: ${input.splitDuration}s)...`);

  const promptText = `Lakukan analisis mendalam (Request 1: Video Analysis) untuk video ini.
Split Segmentasi Durasi yang diminta: ${input.splitDuration} detik per segmen.
Judul / Konteks Video: ${input.sourceTitle || 'Video Showcase'}
${input.customInstructions ? `Instruksi Tambahan: ${input.customInstructions}` : ''}

Pastikan output adalah STRICT JSON sesuai skema dengan breakdown detail per micro-beat!`;

  const contents: any[] = [];
  if (input.base64Data) {
    contents.push({
      inlineData: {
        mimeType: input.mimeType || 'video/mp4',
        data: input.base64Data,
      },
    });
  }
  contents.push({ text: promptText });

  const response = await executeAiTask({
    taskType: 'video_analysis',
    contents,
    systemInstruction: SYSTEM_INSTRUCTION,
    preferredModel: input.preferredModel,
    customApiKey: input.customApiKey,
    clientAccessCode: input.clientAccessCode,
    temperature: 0.2,
    responseMimeType: 'application/json',
  });

  const parsed = extractJsonFromText<VideoAnalystOutput>(response.text);
  if (!parsed || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
    logger.warn('[Video Analyst Agent] Failed to parse strict JSON, building fallback structured scenes...');
    return buildFallbackAnalystOutput(input, response.text);
  }

  parsed.split_duration_seconds = input.splitDuration;
  return parsed;
}

function buildFallbackAnalystOutput(input: VideoAnalystInput, rawText: string): VideoAnalystOutput {
  const duration = input.videoDuration || 30;
  const splitSec = input.splitDuration || 10;
  const totalSegments = Math.max(1, Math.ceil(duration / splitSec));

  const scenes: VideoAnalystSegment[] = [];
  for (let i = 0; i < totalSegments; i++) {
    const startSec = i * splitSec;
    const endSec = Math.min((i + 1) * splitSec, duration);
    const startFmt = formatTime(startSec);
    const endFmt = formatTime(endSec);

    scenes.push({
      segment_id: i + 1,
      time_range: `${startFmt}–${endFmt}`,
      segment_goal: i === 0 ? 'Hook Pembuka & Kejutan' : i === totalSegments - 1 ? 'Call To Action & Penutup' : 'Demonstrasi Detail Produk',
      micro_beats: [
        {
          time_range: `${startSec}–${endSec} detik`,
          visual: rawText ? rawText.slice(0, 300) : `Adegan visual pada menit ${startFmt} sampai ${endFmt}`,
          action: 'Subjek memperagakan dan menunjukkan produk utama dengan gerakan natural.',
          camera: 'Medium shot, eye-level, smooth movement',
          lighting: 'Natural bright ambient lighting',
          text_overlay: 'none',
          visual_effects: 'none',
          voice: 'none',
          audio: 'Suara lingkungan sekitar dan interaksi produk',
          subject_reference: ['Presenter / Model reference'],
          product_reference: [input.sourceTitle || 'Produk utama'],
        },
      ],
    });
  }

  return {
    video_summary: rawText.slice(0, 200) || 'Video analisis produk dan demonstrasi',
    product_analysis: {
      product_name: input.sourceTitle || 'Produk Unggulan',
      main_category: 'Produk & Konten Kreatif',
      key_features: ['Visual menarik', 'Demonstrasi produk jelas', 'Desain estetik'],
    },
    total_duration_seconds: duration,
    split_duration_seconds: splitSec,
    scenes,
  };
}

function formatTime(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
