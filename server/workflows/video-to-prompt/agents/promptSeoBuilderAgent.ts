import { executeAiTask } from '@/server/services/aiRouter';
import { logger } from '@/server/core/utils/logger';
import { extractJsonFromText } from '@/server/core/utils/jsonParser';
import type { VideoAnalystOutput, PromptSeoBuilderOutput, GeneratedScenePrompt } from '../types';

export interface PromptSeoBuilderInput {
  analysis: VideoAnalystOutput;
  targetAi?: string;
  sourceTitle?: string;
  preferredModel?: string;
  customApiKey?: string;
  clientAccessCode?: string;
}

const SYSTEM_INSTRUCTION = `Anda adalah "REQUEST 2: Content Generation & Marketing SEO Engine" dari Tools Satset.

TUGAS UTAMA:
Mengubah hasil JSON Storyboard Analysis (dari Request 1: Video Analyst) menjadi paket konten lengkap, siap pakai, dan sangat detail:
1. CAPTION MARKETING & SEO:
   - Dibuat melalui tahapan: Video Analysis -> Scene Understanding -> Product Understanding -> Marketing Analysis -> Caption Generation.
   - Mengandung emotional hook yang kuat, angle marketing produk, keunggulan produk/fitur utama, dan Call to Action natural.
   - Gaya bahasa: Bahasa Indonesia formal-ramah, menarik, engaging, tanpa spam tag di dalam kalimat.
2. 5 HASHTAG SEO:
   - Tepat 5 buah hashtag teroptimasi: 1 Kategori Produk, 1 Niche Spesifik, 1 Target Audience, 1 Tren Konten, 1 SEO Keyword.
   - Format: array of string dengan awalan # (contoh: ["#KesetKamarMandi", "#KesetKucing", "#KesetRumah", "#DekorasiKamarMandi", "#PerlengkapanRumah"]).
3. FULL SCENE PROMPT PER SCENE:
   - Setiap adegan/scene WAJIB dipecah menjadi sub-segment waktu (misalnya per 2 detik atau sesuai perpindahan ketukan aksi).
   - Format persis untuk setiap sub-segment adalah:

[Waktu, contoh: 0–2 detik]
Visual: [Jelaskan detail lokasi, objek utama, subjek manusia/model, pakaian, warna, posisi objek, background, komposisi kamera]
Aksi: [Jelaskan gerakan objek, ekspresi manusia, interaksi, perubahan scene]
voice: [Kata dialog manusia atau voice over yang relevan]

Aturan penulisan full_scene_prompt_text:
- Waktu ditulis "X–Y detik" (misal: 0–2 detik, 2–3,8 detik, 3,8–5,5 detik, dst).
- Baris berikutnya "Visual: ..."
- Baris berikutnya "Aksi: ..."
- Baris berikutnya "voice: ..." (menggunakan huruf kecil "voice:")
- Berikan jeda satu baris kosong antar sub-segment waktu.
- Jangan tambahkan label lain kecuali memang ada instruksi khusus.

4. PHOTO PROMPT SEED:
   - Satu prompt sinematik Bahasa Inggris tingkat tinggi (8K photorealistic) yang merangkum adegan kunci segmen tersebut untuk digenerate di modul Photo Prompt Generator.

OUTPUT WAJIB DALAM STRICT JSON FORMAT:
{
  "caption": "Dikira kucing tidur di lantai, ternyata keset kamar mandi 😱🐱 Bentuknya realistis banget sampai bikin orang berhenti lihat. Dengan bulu yang tebal, lembut, dan empuk saat diinjak, keset kucing ini bikin kamar mandi jadi lebih nyaman sekaligus estetik ✨",
  "hashtags": [
    "#KesetKamarMandi",
    "#KesetKucing",
    "#KesetRumah",
    "#DekorasiKamarMandi",
    "#PerlengkapanRumah"
  ],
  "scenes": [
    {
      "scene_number": 1,
      "time_range": "00:00–00:10",
      "full_scene_prompt_text": "0–2 detik\\nVisual: Di dalam toko perlengkapan rumah yang terang, seekor kucing oranye besar terbaring di lantai. Tiga wanita muda (satu mengenakan hijab hitam dan celana jeans, satu mengenakan kaus krem dan celana hitam, satu lagi mengenakan hijab biru dan kemeja kotak-kotak sambil membawa keranjang merah) sedang berkumpul dan tampak terkejut.\\n\\nAksi: Tiga wanita menunduk menatap \\"kucing\\" di lantai, menunjukkan rasa penasaran dan terkejut yang besar.\\n\\nvoice: Lihat tuh, orang-orang sampai berhenti gara-gara keset ini.\\n\\n2–3,8 detik\\nVisual: Jarak menengah-dekat, wanita berkaus krem berlutut dan mengulurkan tangan untuk mengelus punggung kucing, sementara temannya di samping berdecak kagum dan tersenyum.\\n\\nAksi: Wanita mengulurkan tangan mengelus bulu kucing, ekspresi temannya terlihat sangat hidup.\\n\\nvoice: Awalnya dikira kucing, ternyata keset kamar mandi.\\n\\n3,8–5,5 detik\\nVisual: Pegawai toko dan pembeli bersama-sama mengangkat keset berbentuk kucing dari lantai, memperlihatkan wujud aslinya sebagai keset kamar mandi.\\n\\nAksi: Pegawai toko dan pembeli bersama-sama mengangkat keset yang lembut, menampilkan kelenturan dan bentuknya.\\n\\nvoice: Pas dipegang, bulunya tebal dan lembut banget.",
      "photo_prompt_seed": "A highly realistic plush 3D orange cat floor mat in a modern bright bathroom interior, fluffy soft microfiber texture, top-angle shot, 8k resolution, cinematic lighting"
    }
  ]
}`;

export async function runPromptSeoBuilderAgent(input: PromptSeoBuilderInput): Promise<PromptSeoBuilderOutput> {
  logger.info(`[Prompt SEO Builder Agent - Request 2] Generating Content, SEO & Prompts for ${input.analysis.scenes?.length || 0} scenes...`);

  const promptText = `Berikut adalah data hasil Request 1 (Video Analyst):
${JSON.stringify(input.analysis, null, 2)}

Target AI Generator: ${input.targetAi || 'Veo, Kling, Runway Gen-3, Sora'}
Nama Produk / Konteks: ${input.sourceTitle || input.analysis.product_analysis?.product_name || 'Produk Unggulan'}

Buat output STRICT JSON yang memuat:
1. Caption SEO & Marketing yang emosional dan persuasif.
2. Tepat 5 Hashtags SEO yang relevan.
3. scenes array berisi scene_number, time_range, full_scene_prompt_text (format micro-beat lengkap), dan photo_prompt_seed.`;

  const response = await executeAiTask({
    taskType: 'prompt_generation',
    contents: [{ text: promptText }],
    systemInstruction: SYSTEM_INSTRUCTION,
    preferredModel: input.preferredModel,
    customApiKey: input.customApiKey,
    clientAccessCode: input.clientAccessCode,
    temperature: 0.3,
    responseMimeType: 'application/json',
  });

  const parsed = extractJsonFromText<PromptSeoBuilderOutput>(response.text);
  if (!parsed || !parsed.caption || !Array.isArray(parsed.scenes) || parsed.scenes.length === 0) {
    logger.warn('[Prompt SEO Builder Agent] Parsing failed, synthesizing structured output from analysis...');
    return buildFallbackBuilderOutput(input);
  }

  // Ensure exactly 5 hashtags
  if (!Array.isArray(parsed.hashtags) || parsed.hashtags.length === 0) {
    parsed.hashtags = generateDefaultHashtags(input.sourceTitle || input.analysis.product_analysis?.product_name);
  } else if (parsed.hashtags.length > 5) {
    parsed.hashtags = parsed.hashtags.slice(0, 5);
  }

  return parsed;
}

function buildFallbackBuilderOutput(input: PromptSeoBuilderInput): PromptSeoBuilderOutput {
  const prodName = input.sourceTitle || input.analysis.product_analysis?.product_name || 'Produk';
  const category = input.analysis.product_analysis?.main_category || 'Produk Pilihan';
  
  const caption = `${prodName} yang viral dan bikin penasaran! ✨ Solusi praktis dengan desain estetik dan fungsional untuk kebutuhan harian Anda. Wajib punya sebelum kehabisan! 🔥`;
  const hashtags = generateDefaultHashtags(prodName);

  const scenes: GeneratedScenePrompt[] = (input.analysis.scenes || []).map((seg, idx) => {
    let fullText = '';
    if (seg.micro_beats && seg.micro_beats.length > 0) {
      fullText = seg.micro_beats.map((b) => {
        const lines: string[] = [
          b.time_range || '0–2 detik',
          `Visual: ${b.visual}`,
          `Aksi: ${b.action}`,
        ];
        if (b.voice && b.voice !== 'none') {
          lines.push(`voice: ${b.voice}`);
        } else {
          lines.push(`voice: ${prodName} solusinya, bikin aktivitas harian jadi jauh lebih praktis.`);
        }
        return lines.join('\n');
      }).join('\n\n');
    } else {
      fullText = `0–10 detik\nVisual: Demonstrasi produk ${prodName} dalam pencahayaan yang jelas dan menarik.\nAksi: Subjek memperagakan fitur utama produk.\nvoice: Produk ini beneran wajib punya buat kamu.`;
    }

    return {
      scene_number: seg.segment_id || idx + 1,
      time_range: seg.time_range || `00:${String(idx * 10).padStart(2, '0')}–00:${String((idx + 1) * 10).padStart(2, '0')}`,
      full_scene_prompt_text: fullText,
      photo_prompt_seed: `High resolution commercial photograph of ${prodName}, professional studio lighting, 8k, sharp focus`,
    };
  });

  return {
    caption,
    hashtags,
    scenes,
  };
}

function generateDefaultHashtags(productName?: string): string[] {
  const clean = (productName || 'Produk').replace(/[^a-zA-Z0-9]/g, '');
  return [
    `#${clean || 'ProdukPilihan'}`,
    '#RekomendasiProduk',
    '#BarangUnik',
    '#RacunBelanja',
    '#ViralDiTikTok',
  ];
}
