import { logger } from '@/server/core/utils/logger';
import {
  ProductDescriptionBlock,
  ProductReviewItem,
  ProductSaleProp,
  ProductSkuItem,
  ProductSpecification,
  ProductViewData,
} from './types';

const productViewCache = new Map<string, { timestamp: number; data: ProductViewData }>();
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function extractCleanInput(rawInput: string): { type: 'url' | 'product_id'; value: string; productId?: string } {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) {
    throw new Error('Silakan masukkan Link Produk atau ID Produk terlebih dahulu.');
  }

  // Check if user entered a pure numeric Product ID (e.g., 1730809384388953990)
  const pureDigits = trimmed.replace(/\s+/g, '');
  if (/^\d{10,25}$/.test(pureDigits)) {
    return {
      type: 'product_id',
      value: `https://shop-id.tokopedia.com/pdp/${pureDigits}`,
      productId: pureDigits,
    };
  }

  // Extract URL from pasted share text if present
  const urlMatch = trimmed.match(/https?:\/\/[^\s]+/i);
  let url = urlMatch ? urlMatch[0].replace(/[)\]}>,;."']+$/, '') : trimmed;
  if (!/^https?:\/\//i.test(url)) {
    if (url.includes('.') && !url.includes(' ')) {
      url = `https://${url}`;
    } else {
      const embeddedDigits = trimmed.match(/\b(\d{15,25})\b/);
      if (embeddedDigits) {
        return {
          type: 'product_id',
          value: `https://shop-id.tokopedia.com/pdp/${embeddedDigits[1]}`,
          productId: embeddedDigits[1],
        };
      }
      throw new Error('Format tidak dikenali. Masukkan link produk (contoh: https://shop-id.tokopedia.com/pdp/...) atau ID Produk numerik.');
    }
  }

  // Validate URL syntax
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Protokol URL harus http atau https.');
    }
  } catch {
    throw new Error('Link URL produk tidak valid.');
  }

  return {
    type: 'url',
    value: url,
    productId: extractProductIdFromUrl(url),
  };
}

function extractProductIdFromUrl(url: string): string | undefined {
  try {
    const u = new URL(url);
    const paramId =
      u.searchParams.get('product_id') ||
      u.searchParams.get('item_id') ||
      u.searchParams.get('pdp_id');
    if (paramId && /^\d{12,25}$/.test(paramId)) {
      return paramId;
    }
    const pathMatch =
      u.pathname.match(/\/(?:pdp|product)(?:\/[^\/]+)*\/(\d{14,25})(?:\/|$)/i) ||
      u.pathname.match(/\/(\d{17,25})(?:\/|$)/);
    if (pathMatch) {
      return pathMatch[1];
    }
  } catch {
    // ignore
  }
  return undefined;
}

async function resolveShortlinkIfNeeded(url: string): Promise<string> {
  const isShortlink =
    /vt\.tiktok\.com|vm\.tiktok\.com|vt\.tokopedia\.com|tokopedia\.link|\/t\//i.test(url);
  if (!isShortlink) return url;

  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      headers: {
        'User-Agent':
          'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(8000),
    });
    if (res.url) return res.url;
  } catch (err) {
    logger.warn('[ProductView] Shortlink redirect resolution error:', err);
  }
  return url;
}

function decodeHtmlEntities(str: string): string {
  return (str || '')
    .replace(/&#x27;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

function formatNumberDisplay(num: number): string {
  if (!Number.isFinite(num) || num <= 0) return '0';
  return num.toLocaleString('id-ID');
}

function extractLoaderData(html: string): any | null {
  const scriptMatches = html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi);
  for (const match of scriptMatches) {
    const body = match[1]?.trim();
    if (!body || !body.includes('"loaderData"')) continue;
    try {
      const parsed = JSON.parse(body);
      if (parsed && parsed.loaderData) {
        return parsed.loaderData;
      }
    } catch {
      // continue searching
    }
  }
  return null;
}

function extractJsonLd(html: string): any[] {
  const results: any[] = [];
  const matches = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of matches) {
    try {
      const parsed = JSON.parse(m[1].trim());
      if (Array.isArray(parsed)) results.push(...parsed);
      else results.push(parsed);
    } catch {
      // ignore invalid JSON-LD
    }
  }
  return results;
}

function parseFromLoaderData(
  loaderData: any,
  fallbackId: string,
  canonicalUrl: string,
  inputType: 'url' | 'product_id',
  semanticUrl?: string
): ProductViewData | null {
  const pdpKey = Object.keys(loaderData).find((k) => k.includes('pdp'));
  if (!pdpKey) return null;

  const pdp = loaderData[pdpKey];
  const pc = pdp?.page_config;
  const componentsMap = pc?.components_map || {};
  const compProduct = Object.values(componentsMap).find(
    (c: any) => c?.component_type === 'product_info'
  ) as any;

  const compData = compProduct?.component_data || {};
  const pi = compData.product_info || pc?.global_data?.product_info;
  if (!pi || !pi.title) return null;

  const productId = String(pi.product_id || fallbackId || '').trim();
  const routeCanonical = pdp?.route_info?.canonical_url;

  const images: string[] = [];
  const thumbnails: string[] = [];
  if (Array.isArray(pi.images)) {
    for (const img of pi.images) {
      const mainUrl = img?.url_list?.[0] || img?.url_list?.[1];
      const thumbUrl = img?.thumb_url_list?.[0] || mainUrl;
      if (mainUrl && !images.includes(mainUrl)) {
        images.push(mainUrl);
        thumbnails.push(thumbUrl || mainUrl);
      }
    }
  }

  const saleProps: ProductSaleProp[] = Array.isArray(pi.sale_props)
    ? pi.sale_props.map((sp: any) => ({
        propId: String(sp.prop_id || ''),
        propName: String(sp.prop_name || 'Varian'),
        hasImage: Boolean(sp.has_image),
        values: Array.isArray(sp.sale_prop_values)
          ? sp.sale_prop_values.map((v: any) => ({
              propValueId: String(v.prop_value_id || ''),
              propValue: String(v.prop_value || ''),
              imageUrl: v.image?.url_list?.[0],
              thumbUrl: v.image?.thumb_url_list?.[0] || v.image?.url_list?.[0],
            }))
          : [],
      }))
    : [];

  const skus: ProductSkuItem[] = Array.isArray(pi.skus)
    ? pi.skus.map((sku: any) => ({
        skuId: String(sku.sku_id || ''),
        salePropValueIds: String(sku.sale_prop_value_ids || ''),
        stock: Number(sku.stock || 0),
        purchaseLimit: sku.purchase_limit ? Number(sku.purchase_limit) : undefined,
        price: {
          salePriceFormat: String(sku.price?.sale_price_format || ''),
          originPriceFormat: sku.price?.origin_price_format
            ? String(sku.price.origin_price_format)
            : undefined,
          discountFormat: sku.price?.discount_format
            ? String(sku.price.discount_format)
            : undefined,
          currencySymbol: String(sku.price?.currency_symbol || 'Rp'),
          salePriceDecimal: sku.price?.sale_price_decimal
            ? String(sku.price.sale_price_decimal)
            : undefined,
          originPriceDecimal: sku.price?.origin_price_decimal
            ? String(sku.price.origin_price_decimal)
            : undefined,
        },
        props: Array.isArray(sku.sku_sale_props)
          ? sku.sku_sale_props.map((p: any) => ({
              propId: String(p.prop_id || ''),
              propName: String(p.prop_name || ''),
              propValueId: String(p.prop_value_id || ''),
              propValue: String(p.prop_value || ''),
            }))
          : [],
      }))
    : [];

  const totalStock = skus.reduce((acc, s) => acc + (Number.isFinite(s.stock) ? s.stock : 0), 0);

  const specifications: ProductSpecification[] = Array.isArray(pi.specifications)
    ? pi.specifications
        .filter((s: any) => s?.name && s?.value)
        .map((s: any) => ({ name: String(s.name), value: String(s.value) }))
    : [];

  const descriptionBlocks: ProductDescriptionBlock[] = [];
  const textParts: string[] = [];
  if (Array.isArray(pi.desc_blocks)) {
    for (const block of pi.desc_blocks) {
      if (block?.type === 'text' && block.text) {
        const cleanText = String(block.text).trim();
        if (cleanText) {
          descriptionBlocks.push({ type: 'text', text: cleanText });
          textParts.push(cleanText);
        }
      } else if (block?.type === 'image' && block.image?.url_list?.[0]) {
        descriptionBlocks.push({
          type: 'image',
          imageUrl: String(block.image.url_list[0]),
        });
      }
    }
  }

  const categories: string[] = Array.isArray(compData.categories)
    ? compData.categories
        .map((c: any) => String(c.category_name || '').trim())
        .filter(Boolean)
    : [];

  const shopInfo = compData.shop_info || {};
  const sellerObj = pi.seller || {};
  const sellerName = shopInfo.shop_name || sellerObj.name || '';
  const sellerId = String(shopInfo.seller_id || sellerObj.seller_id || pi.seller_id || '');

  const reviewsSource = compData.review_info?.product_reviews || [];
  const reviews: ProductReviewItem[] = Array.isArray(reviewsSource)
    ? reviewsSource.slice(0, 10).map((r: any) => ({
        reviewId: String(r.review_id || Math.random()),
        rating: Number(r.review_rating || 5),
        reviewerName: String(r.reviewer_name || 'Pembeli'),
        reviewerAvatar: r.reviewer_avatar_url ? String(r.reviewer_avatar_url) : undefined,
        reviewText: String(r.review_text || ''),
        isVerifiedPurchase: Boolean(r.is_verified_purchase),
        reviewTime: r.review_time ? String(r.review_time) : undefined,
        skuName: r.sku_specification ? String(r.sku_specification) : undefined,
      }))
    : [];

  const headerVideoInfo = pi.header_video?.video_infos?.[0];
  const video = headerVideoInfo?.main_url
    ? {
        url: String(headerVideoInfo.main_url),
        posterUrl: pi.header_video?.post_url ? String(pi.header_video.post_url) : images[0],
        duration: pi.header_video?.duration ? Number(pi.header_video.duration) : undefined,
        width: headerVideoInfo.width ? Number(headerVideoInfo.width) : undefined,
        height: headerVideoInfo.height ? Number(headerVideoInfo.height) : undefined,
      }
    : undefined;

  const soldCount = Number(pi.sold_count || 0);
  const rating = Number(pi.review?.product_rating || 0);
  const reviewCount = Number(pi.review?.review_count || compData.review_info?.total_reviews || 0);

  return {
    productId,
    platform: 'tokopedia_shop',
    inputType,
    canonicalUrl: canonicalUrl || routeCanonical || `https://shop-id.tokopedia.com/pdp/${productId}`,
    semanticUrl,
    title: String(pi.title),
    price: {
      realPrice: String(pi.price?.real_price || (skus[0] ? `${skus[0].price.currencySymbol}${skus[0].price.salePriceFormat}` : '-')),
      originalPrice: pi.price?.original_price ? String(pi.price.original_price) : undefined,
      discount: pi.price?.discount ? String(pi.price.discount) : undefined,
      currency: String(pi.price?.currency || 'IDR'),
      currencySymbol: String(pi.price?.currency_symbol || 'Rp'),
      minSkuPrice: pi.price?.min_sku_price ? String(pi.price.min_sku_price) : undefined,
      maxSkuPrice: pi.price?.max_sku_price ? String(pi.price.max_sku_price) : undefined,
      minSkuOriginalPrice: pi.price?.min_sku_original_price
        ? String(pi.price.min_sku_original_price)
        : undefined,
      isIntervalPrice: Boolean(pi.price?.is_interval_price),
    },
    soldCount,
    soldCountDisplay: formatNumberDisplay(soldCount),
    totalStock,
    rating,
    reviewCount,
    categories,
    images,
    thumbnails,
    video,
    saleProps,
    skus,
    specifications,
    descriptionText: textParts.join('\n').trim(),
    descriptionBlocks,
    logistic: pi.logistic
      ? {
          deliveryName: pi.logistic.delivery_name ? String(pi.logistic.delivery_name) : undefined,
          leadTime: pi.logistic.lead_time ? String(pi.logistic.lead_time) : undefined,
          shippingFeeText: pi.logistic.shipping_fee?.price_str
            ? String(pi.logistic.shipping_fee.price_str)
            : undefined,
          freeShipping: Boolean(pi.logistic.free_shipping),
          shipFrom: pi.logistic.event_tracking?.ship_from
            ? String(pi.logistic.event_tracking.ship_from)
            : undefined,
        }
      : undefined,
    seller: sellerName
      ? {
          sellerId,
          name: String(sellerName),
          avatarUrl:
            shopInfo.shop_logo?.url_list?.[0] || sellerObj.avatar?.url_list?.[0] || undefined,
          rating: shopInfo.shop_rating ? String(shopInfo.shop_rating) : sellerObj.rating ? String(sellerObj.rating) : undefined,
          productCount: shopInfo.on_sell_product_count || sellerObj.product_count,
          soldCount: shopInfo.sold_count || shopInfo.global_sold_count,
          followersCount: shopInfo.followers_count ? String(shopInfo.followers_count) : undefined,
          shopLink:
            typeof shopInfo.shop_link === 'string' && shopInfo.shop_link.startsWith('http')
              ? shopInfo.shop_link
              : undefined,
        }
      : undefined,
    reviews,
    fetchedAt: new Date().toISOString(),
  };
}

function parseFromGenericHtml(
  html: string,
  productId: string,
  canonicalUrl: string,
  inputType: 'url' | 'product_id'
): ProductViewData | null {
  const ldItems = extractJsonLd(html);
  const pg = ldItems.find(
    (item) => item && (item['@type'] === 'ProductGroup' || item['@type'] === 'Product')
  );
  const breadcrumb = ldItems.find((item) => item && item['@type'] === 'BreadcrumbList');

  const ogTitle =
    html.match(/<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
    html.match(/<title>([^<]+)<\/title>/i)?.[1];
  const ogDesc =
    html.match(/<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']+)["']/i)?.[1] ||
    html.match(/<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i)?.[1];
  const ogImage =
    html.match(/<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i)?.[1];

  const rawTitle = decodeHtmlEntities(pg?.name || ogTitle || '');
  if (!rawTitle || /security check|captcha|something went wrong|request blocked/i.test(rawTitle)) {
    return null;
  }

  const images: string[] = [];
  if (Array.isArray(pg?.image)) {
    for (const im of pg.image) {
      const u = typeof im === 'string' ? im : im?.contentUrl || im?.url;
      if (u && !images.includes(u)) images.push(u);
    }
  } else if (pg?.image) {
    const u = typeof pg.image === 'string' ? pg.image : pg.image?.contentUrl || pg.image?.url;
    if (u) images.push(u);
  }
  if (ogImage && !images.includes(ogImage)) {
    images.unshift(decodeHtmlEntities(ogImage));
  }

  const categories: string[] = Array.isArray(breadcrumb?.itemListElement)
    ? breadcrumb.itemListElement
        .slice(1, -1)
        .map((el: any) => String(el?.name || '').trim())
        .filter(Boolean)
    : [];

  let realPrice = '-';
  const firstOffer = Array.isArray(pg?.hasVariant)
    ? pg.hasVariant[0]?.offers
    : Array.isArray(pg?.offers)
      ? pg.offers[0]
      : pg?.offers;
  if (firstOffer?.price) {
    const sym = firstOffer.priceCurrency === 'IDR' ? 'Rp' : firstOffer.priceCurrency || 'Rp';
    realPrice = `${sym}${Number(firstOffer.price).toLocaleString('id-ID')}`;
  }

  return {
    productId: String(pg?.productGroupID || productId || ''),
    platform: canonicalUrl.includes('tokopedia.com') ? 'tokopedia_shop' : 'unknown',
    inputType,
    canonicalUrl,
    title: rawTitle.replace(/\s*[-|]\s*(Shop \| Tokopedia|Tokopedia|TikTok Shop).*$/i, '').trim(),
    price: {
      realPrice,
      currency: firstOffer?.priceCurrency || 'IDR',
      currencySymbol: 'Rp',
    },
    soldCount: 0,
    soldCountDisplay: '0',
    totalStock: 0,
    rating: Number(pg?.aggregateRating?.ratingValue || 0),
    reviewCount: Number(pg?.aggregateRating?.reviewCount || 0),
    categories,
    images,
    thumbnails: images,
    saleProps: [],
    skus: [],
    specifications: [],
    descriptionText: decodeHtmlEntities(pg?.description || ogDesc || ''),
    descriptionBlocks: [],
    seller: pg?.brand?.name
      ? {
          sellerId: '',
          name: String(pg.brand.name),
        }
      : undefined,
    reviews: [],
    fetchedAt: new Date().toISOString(),
  };
}

async function fetchProductHtmlWithStrategies(urlsToTry: string[]): Promise<{ html: string; finalUrl: string } | null> {
  const userAgents = [
    'Discordbot/2.0',
    'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  ];

  for (const targetUrl of urlsToTry) {
    for (const ua of userAgents) {
      try {
        const res = await fetch(targetUrl, {
          method: 'GET',
          redirect: 'follow',
          headers: {
            'User-Agent': ua,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
          },
          signal: AbortSignal.timeout(10000),
        });

        const html = await res.text();
        if (html && html.includes('"loaderData"') && html.includes('product_info')) {
          return { html, finalUrl: res.url || targetUrl };
        }
        // If we got semantic URL via redirect on a challenge page, keep track and retry semantic URL with Discordbot
        if (res.url && res.url !== targetUrl && res.url.includes('/pdp/') && ua !== 'Discordbot/2.0') {
          const cleanSemantic = res.url.split('?')[0];
          const botRes = await fetch(cleanSemantic, {
            method: 'GET',
            redirect: 'follow',
            headers: { 'User-Agent': 'Discordbot/2.0' },
            signal: AbortSignal.timeout(10000),
          });
          const botHtml = await botRes.text();
          if (botHtml && botHtml.includes('"loaderData"')) {
            return { html: botHtml, finalUrl: cleanSemantic };
          }
        }
        // Also return valid generic HTML if it contains Product JSON-LD
        if (html && (html.includes('application/ld+json') && html.includes('Product'))) {
          return { html, finalUrl: res.url || targetUrl };
        }
      } catch (err) {
        logger.warn(`[ProductView] Fetch strategy failed (${ua.slice(0, 15)} @ ${targetUrl}):`, err);
      }
    }
  }

  return null;
}

export async function fetchProductViewData(rawInput: string): Promise<ProductViewData> {
  const parsedInput = extractCleanInput(rawInput);
  const resolvedUrl =
    parsedInput.type === 'url' ? await resolveShortlinkIfNeeded(parsedInput.value) : parsedInput.value;

  const productId = parsedInput.productId || extractProductIdFromUrl(resolvedUrl) || '';
  const cacheKey = productId ? `id:${productId}` : `url:${resolvedUrl}`;

  const cached = productViewCache.get(cacheKey);
  if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
    logger.info('[ProductView] Cache hit:', cacheKey);
    return { ...cached.data, inputType: parsedInput.type };
  }

  const candidateUrls: string[] = [];
  if (productId) {
    // Direct semantic-path bypass for shop-id.tokopedia.com (returns full SSR loaderData in 1 request)
    candidateUrls.push(`https://shop-id.tokopedia.com/pdp/product/${productId}`);
    candidateUrls.push(`https://shop-id.tokopedia.com/pdp/${productId}`);
    candidateUrls.push(`https://shop.tiktok.com/view/product/${productId}`);
  }
  if (resolvedUrl && !candidateUrls.includes(resolvedUrl)) {
    candidateUrls.push(resolvedUrl);
  }

  const canonicalUrl = productId
    ? `https://shop-id.tokopedia.com/pdp/${productId}`
    : resolvedUrl;

  const fetched = await fetchProductHtmlWithStrategies(candidateUrls);
  if (!fetched) {
    throw new Error(
      'Gagal mengambil detail produk dari link atau ID tersebut. Pastikan produk masih aktif, bersifat publik, dan ID/URL sudah benar.'
    );
  }

  const loaderData = extractLoaderData(fetched.html);
  let productData: ProductViewData | null = null;

  if (loaderData) {
    productData = parseFromLoaderData(
      loaderData,
      productId,
      canonicalUrl,
      parsedInput.type,
      fetched.finalUrl.includes('/pdp/') ? fetched.finalUrl : undefined
    );
  }

  if (!productData) {
    productData = parseFromGenericHtml(fetched.html, productId, canonicalUrl, parsedInput.type);
  }

  if (!productData) {
    throw new Error(
      'Data produk tidak ditemukan atau halaman dilindungi verifikasi platform. Silakan coba link produk lain atau periksa kembali ID Produk.'
    );
  }

  productViewCache.set(cacheKey, { timestamp: Date.now(), data: productData });
  return productData;
}
