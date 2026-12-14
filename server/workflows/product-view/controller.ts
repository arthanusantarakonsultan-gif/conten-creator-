import { Request, Response } from 'express';
import { logger } from '@/server/core/utils/logger';
import { fetchProductViewData } from './service';

const ALLOWED_MEDIA_HOSTS = [
  'ibyteimg.com',
  'tiktokcdn.com',
  'tiktokcdn-us.com',
  'tiktokcdn-eu.com',
  'tokopedia.net',
  'tokopedia.com',
  'tikwm.com',
];

function isSafeExternalMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return ALLOWED_MEDIA_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

export async function getProductViewController(req: Request, res: Response) {
  try {
    const input = (req.body?.input ?? req.body?.url ?? req.query?.input ?? '') as string;
    if (!input || typeof input !== 'string' || !input.trim()) {
      return res.status(400).json({ error: 'Link atau ID Produk wajib diisi.' });
    }

    const product = await fetchProductViewData(input);
    return res.json({
      success: true,
      product,
    });
  } catch (error: any) {
    logger.warn('[ProductViewController] Error:', error?.message || error);
    return res.status(400).json({
      error: error?.message || 'Gagal mengambil data produk dari link atau ID yang diberikan.',
    });
  }
}

export async function productMediaProxyController(req: Request, res: Response) {
  try {
    const mediaUrl = req.query.url as string;
    const filename = (req.query.filename as string) || 'product_media';
    const isDownload = req.query.download === 'true';

    if (!mediaUrl || !isSafeExternalMediaUrl(mediaUrl)) {
      return res.status(400).send('URL media tidak valid atau domain tidak diizinkan.');
    }

    const headers: Record<string, string> = {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      Referer: 'https://shop-id.tokopedia.com/',
    };

    if (req.headers.range) {
      headers['Range'] = req.headers.range as string;
    }

    const upstream = await fetch(mediaUrl, {
      headers,
      signal: AbortSignal.timeout(15000),
    });

    if (!upstream.ok && upstream.status !== 206) {
      return res.status(upstream.status).send('Gagal memuat media produk.');
    }

    const contentType = upstream.headers.get('content-type') || 'image/webp';
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.setHeader('Accept-Ranges', 'bytes');

    const contentRange = upstream.headers.get('content-range');
    if (contentRange) res.setHeader('Content-Range', contentRange);

    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.setHeader('Content-Length', contentLength);

    if (isDownload) {
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${encodeURIComponent(filename)}"`
      );
    }

    res.status(upstream.status);
    const buf = Buffer.from(await upstream.arrayBuffer());
    return res.send(buf);
  } catch (error: any) {
    logger.warn('[ProductMediaProxy] Error:', error?.message || error);
    return res.status(500).send('Terjadi kesalahan saat memuat media produk.');
  }
}
