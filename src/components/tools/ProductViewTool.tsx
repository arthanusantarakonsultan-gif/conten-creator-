import React, { useState, useEffect, useMemo } from 'react';
import {
  Search,
  Copy,
  Check,
  Loader2,
  AlertCircle,
  ExternalLink,
  Clipboard,
  X,
  Download,
  Star,
  Store,
  Truck,
  Package,
  ChevronLeft,
  ChevronRight,
  Play,
  Image as ImageIcon,
  History,
  Trash2,
  Hash,
  ShoppingBag,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { saveHistoryItem } from '../../lib/history';
import { safeParseJson } from '../../lib/apiHelper';
import { learningSync } from '../../lib/learningSync';
import EngagingLoadingState from '../common/EngagingLoadingState';

export interface ProductViewData {
  productId: string;
  platform: 'tokopedia_shop' | 'tiktok_shop' | 'tokopedia' | 'unknown';
  inputType: 'url' | 'product_id';
  canonicalUrl: string;
  semanticUrl?: string;
  title: string;
  price: {
    realPrice: string;
    originalPrice?: string;
    discount?: string;
    currency: string;
    currencySymbol: string;
    minSkuPrice?: string;
    maxSkuPrice?: string;
    minSkuOriginalPrice?: string;
    isIntervalPrice?: boolean;
  };
  soldCount: number;
  soldCountDisplay: string;
  totalStock: number;
  rating: number;
  reviewCount: number;
  categories: string[];
  images: string[];
  thumbnails: string[];
  video?: {
    url: string;
    posterUrl?: string;
    duration?: number;
    width?: number;
    height?: number;
  };
  saleProps: Array<{
    propId: string;
    propName: string;
    hasImage: boolean;
    values: Array<{
      propValueId: string;
      propValue: string;
      imageUrl?: string;
      thumbUrl?: string;
    }>;
  }>;
  skus: Array<{
    skuId: string;
    salePropValueIds: string;
    stock: number;
    purchaseLimit?: number;
    price: {
      salePriceFormat: string;
      originPriceFormat?: string;
      discountFormat?: string;
      currencySymbol: string;
    };
    props: Array<{
      propId: string;
      propName: string;
      propValueId: string;
      propValue: string;
    }>;
  }>;
  specifications: Array<{ name: string; value: string }>;
  descriptionText: string;
  descriptionBlocks: Array<{ type: 'text' | 'image'; text?: string; imageUrl?: string }>;
  logistic?: {
    deliveryName?: string;
    leadTime?: string;
    shippingFeeText?: string;
    freeShipping?: boolean;
    shipFrom?: string;
  };
  seller?: {
    sellerId: string;
    name: string;
    avatarUrl?: string;
    rating?: string;
    productCount?: string | number;
    soldCount?: string | number;
    followersCount?: string;
    shopLink?: string;
  };
  reviews: Array<{
    reviewId: string;
    rating: number;
    reviewerName: string;
    reviewerAvatar?: string;
    reviewText: string;
    isVerifiedPurchase?: boolean;
    skuName?: string;
  }>;
  fetchedAt: string;
}

interface ProductViewToolProps {
  initialInput?: string;
}

const LOCAL_HISTORY_KEY = 'satset_product_view_history_v1';

function buildProxyUrl(rawUrl?: string, download = false, filename = 'produk_media'): string {
  if (!rawUrl) return '';
  const base = `/api/product-view/media-proxy?url=${encodeURIComponent(rawUrl)}`;
  return download ? `${base}&download=true&filename=${encodeURIComponent(filename)}` : base;
}

export default function ProductViewTool({
  initialInput = '',
}: ProductViewToolProps) {
  const [input, setInput] = useState(initialInput);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [product, setProduct] = useState<ProductViewData | null>(null);

  // Media gallery states
  const [activeMediaIndex, setActiveMediaIndex] = useState<number>(0);
  const [showVideoMode, setShowVideoMode] = useState<boolean>(false);
  const [variantOverrideImage, setVariantOverrideImage] = useState<string | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  // Variant selection state: propId -> propValueId
  const [selectedProps, setSelectedProps] = useState<Record<string, string>>({});

  // Detail tab & SKU filter state
  const [detailTab, setDetailTab] = useState<'desc' | 'specs' | 'reviews' | 'skus'>('desc');
  const [skuSearch, setSkuSearch] = useState('');

  // Copy feedback states
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Recent history
  const [history, setHistory] = useState<ProductViewData[]>([]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(LOCAL_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setHistory(parsed);
      }
    } catch {
      // ignore invalid history
    }
  }, []);

  useEffect(() => {
    if (initialInput && initialInput.trim()) {
      setInput(initialInput);
      handleFetchProduct(undefined, initialInput);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialInput]);

  const handleCopy = (value: string, key: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  };

  const saveLocalHistory = (item: ProductViewData) => {
    try {
      const next = [item, ...history.filter((h) => h.productId !== item.productId)].slice(0, 8);
      setHistory(next);
      localStorage.setItem(LOCAL_HISTORY_KEY, JSON.stringify(next));

      saveHistoryItem({
        category: 'product_view',
        title: `Produk View: ${item.title.slice(0, 60)}`,
        subtitle: `${item.price.realPrice} · Terjual ${item.soldCountDisplay}`,
        data: {
          sourceText: item.canonicalUrl || item.productId,
          productId: item.productId,
          previewUrl: item.images[0] ? buildProxyUrl(item.images[0]) : undefined,
        },
      });
    } catch {
      // ignore storage errors
    }
  };

  const handleFetchProduct = async (e?: React.FormEvent, customInput?: string) => {
    if (e) e.preventDefault();
    const query = (customInput ?? input).trim();
    if (!query) {
      setError('Masukkan Link Produk atau ID Produk terlebih dahulu.');
      return;
    }

    setIsLoading(true);
    setError(null);
    setVariantOverrideImage(null);
    setShowVideoMode(false);
    setActiveMediaIndex(0);
    setFailedImages({});
    setSkuSearch('');

    learningSync.track('link_pasted', { url: query, source: 'product_view' });

    try {
      const res = await fetch('/api/product-view', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ input: query }),
      });

      const data = await safeParseJson(res);
      if (!data?.product) {
        throw new Error(data?.error || 'Gagal memuat detail produk.');
      }

      const loaded: ProductViewData = data.product;
      setProduct(loaded);

      // Initialize default variant selection from first SKU
      const initialSelection: Record<string, string> = {};
      if (loaded.skus.length > 0 && loaded.skus[0].props.length > 0) {
        for (const p of loaded.skus[0].props) {
          initialSelection[p.propId] = p.propValueId;
        }
      } else if (loaded.saleProps.length > 0) {
        for (const sp of loaded.saleProps) {
          if (sp.values[0]) {
            initialSelection[sp.propId] = sp.values[0].propValueId;
          }
        }
      }
      setSelectedProps(initialSelection);
      setDetailTab(loaded.descriptionText ? 'desc' : loaded.specifications.length > 0 ? 'specs' : 'skus');
      saveLocalHistory(loaded);
    } catch (err: any) {
      setError(err?.message || 'Gagal mengambil data produk dari link atau ID tersebut.');
    } finally {
      setIsLoading(false);
    }
  };

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        setInput(text);
        handleFetchProduct(undefined, text);
      }
    } catch {
      setError('Tidak dapat membaca clipboard otomatis. Silakan tempel manual (Ctrl+V).');
    }
  };

  const matchedSku = useMemo(() => {
    if (!product || product.skus.length === 0) return null;
    const selectedEntries = Object.entries(selectedProps);
    if (selectedEntries.length === 0) return null;

    return (
      product.skus.find((sku) =>
        selectedEntries.every(([propId, valId]) =>
          sku.props.some((p) => p.propId === propId && p.propValueId === valId)
        )
      ) || null
    );
  }, [product, selectedProps]);

  const filteredSkus = useMemo(() => {
    if (!product) return [];
    const q = skuSearch.trim().toLowerCase();
    if (!q) return product.skus;
    return product.skus.filter(
      (sku) =>
        sku.skuId.toLowerCase().includes(q) ||
        sku.props.some((p) => p.propValue.toLowerCase().includes(q))
    );
  }, [product, skuSearch]);

  const activeImageSrc = useMemo(() => {
    if (variantOverrideImage) return buildProxyUrl(variantOverrideImage);
    if (product?.images?.[activeMediaIndex]) {
      return buildProxyUrl(product.images[activeMediaIndex]);
    }
    return '';
  }, [product, activeMediaIndex, variantOverrideImage]);

  const handleDownloadCurrentMedia = () => {
    if (!product) return;
    if (showVideoMode && product.video?.url) {
      const href = buildProxyUrl(product.video.url, true, `produk_${product.productId}.mp4`);
      const a = document.createElement('a');
      a.href = href;
      a.download = `produk_${product.productId}.mp4`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }

    const rawImg = variantOverrideImage || product.images[activeMediaIndex];
    if (!rawImg) return;
    const href = buildProxyUrl(rawImg, true, `produk_${product.productId}_${activeMediaIndex + 1}.webp`);
    const a = document.createElement('a');
    a.href = href;
    a.download = `produk_${product.productId}_${activeMediaIndex + 1}.webp`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Search / Input Card */}
      <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-7 shadow-sm">
        <div className="mb-4">
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            Produk View (Link atau ID Produk)
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Tempel tautan produk Tokopedia / TikTok Shop atau masukkan ID Produk untuk melihat galeri foto, varian SKU, harga, stok, spesifikasi, dan ulasan pembeli secara lengkap.
          </p>
        </div>

        <form onSubmit={handleFetchProduct} className="space-y-3">
          <div className="flex flex-col sm:flex-row items-stretch gap-3">
            <div className="relative flex-1">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Tempel link (https://shop-id.tokopedia.com/pdp/...) atau ID Produk (1730809384388953990)"
                className="w-full h-12 pl-4 pr-28 rounded-xl bg-white border border-slate-200 focus:border-[#5b50e5] focus:ring-2 focus:ring-[#5b50e5]/20 focus:outline-none text-slate-900 placeholder:text-slate-400 text-xs sm:text-sm transition-all"
              />
              {input && (
                <button
                  type="button"
                  onClick={() => setInput('')}
                  aria-label="Hapus input"
                  className="absolute right-21 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={handlePaste}
                className="absolute right-2 top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition-colors flex items-center gap-1.5 border border-slate-200 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Clipboard className="w-3.5 h-3.5 text-slate-500" />
                <span>Tempel</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="h-12 px-6 rounded-xl bg-[#5b50e5] hover:bg-[#4f46e5] disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-2 transition-all shadow-sm shrink-0 text-xs sm:text-sm cursor-pointer whitespace-nowrap"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Memuat...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Lihat Produk</span>
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-0.5">
            <span>Mendukung link shop-id.tokopedia.com, vt.tiktok.com, shop.tiktok.com, maupun ID Produk numerik</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const sampleUrl = 'https://shop-id.tokopedia.com/pdp/1730809384388953990';
                  setInput(sampleUrl);
                  handleFetchProduct(undefined, sampleUrl);
                }}
                className="text-[#5b50e5] hover:underline font-medium cursor-pointer whitespace-nowrap"
              >
                Contoh Link
              </button>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => {
                  const sampleId = '1730809384388953990';
                  setInput(sampleId);
                  handleFetchProduct(undefined, sampleId);
                }}
                className="text-[#5b50e5] hover:underline font-medium cursor-pointer whitespace-nowrap"
              >
                Contoh ID Produk
              </button>
            </div>
          </div>
        </form>

        {error && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3 text-rose-800 text-xs sm:text-sm"
          >
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-rose-600" />
            <div>
              <p className="font-semibold text-rose-900">Gagal Mengambil Data Produk</p>
              <p className="text-rose-700 text-xs mt-0.5">{error}</p>
            </div>
          </motion.div>
        )}
      </div>

      {/* Loading State */}
      <AnimatePresence>
        {isLoading && (
          <EngagingLoadingState
            title="Mengambil Detail Produk Lengkap"
            subtitle="Mengurai link atau ID produk, membaca galeri media, daftar varian SKU, harga, stok, dan spesifikasi toko..."
            badgeText="PRODUK VIEW"
            icon={ShoppingBag}
            steps={[
              'Mengidentifikasi ID Produk & tautan kanonik',
              'Mengambil data halaman produk & informasi penjual',
              'Memetakan variasi SKU, harga, stok, dan galeri gambar',
              'Menyiapkan tampilan detail produk interaktif',
            ]}
            tips={[
              'Anda bisa langsung memasukkan angka ID Produk tanpa harus menyalin URL lengkap.',
              'Klik salah satu opsi varian (seperti warna atau ukuran) untuk melihat harga dan stok spesifik per SKU.',
              'Anda dapat mengunduh foto dan video produk berkualitas tinggi langsung dari galeri di atas.',
            ]}
            estimatedSeconds={4}
          />
        )}
      </AnimatePresence>

      {/* Main Product Detail Card */}
      <AnimatePresence mode="wait">
        {!isLoading && product && (
          <motion.div
            key={product.productId}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="space-y-6"
          >
            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-7 shadow-sm">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
                {/* Left Column: Media Gallery */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="relative aspect-square rounded-2xl overflow-hidden bg-slate-100 border border-slate-200/80">
                    {showVideoMode && product.video?.url ? (
                      <video
                        key={product.video.url}
                        src={buildProxyUrl(product.video.url)}
                        poster={product.video.posterUrl ? buildProxyUrl(product.video.posterUrl) : undefined}
                        controls
                        playsInline
                        className="w-full h-full object-contain bg-slate-950"
                      />
                    ) : activeImageSrc && !failedImages[activeImageSrc] ? (
                      <img
                        src={activeImageSrc}
                        alt={product.title}
                        referrerPolicy="no-referrer"
                        onError={() => setFailedImages((prev) => ({ ...prev, [activeImageSrc]: true }))}
                        className="w-full h-full object-contain bg-white"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center text-slate-400 gap-2 p-6 text-center bg-slate-50">
                        <ImageIcon className="w-10 h-10 text-slate-300" />
                        <span className="text-xs font-medium text-slate-500">Gambar produk tidak tersedia</span>
                      </div>
                    )}

                    {/* Top-right Download Media Button */}
                    {(activeImageSrc || (showVideoMode && product.video?.url)) && (
                      <button
                        type="button"
                        onClick={handleDownloadCurrentMedia}
                        title={showVideoMode ? 'Unduh Video Produk' : 'Unduh Gambar Ini'}
                        className="absolute top-3 right-3 px-3 py-1.5 rounded-lg bg-slate-900/75 hover:bg-slate-900 text-white text-xs font-medium flex items-center gap-1.5 backdrop-blur-xs transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Unduh</span>
                      </button>
                    )}

                    {/* Prev / Next Navigation Arrows */}
                    {!showVideoMode && product.images.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setVariantOverrideImage(null);
                            setActiveMediaIndex((prev) => (prev - 1 + product.images.length) % product.images.length);
                          }}
                          aria-label="Gambar sebelumnya"
                          className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-white border border-slate-200 text-slate-700 flex items-center justify-center shadow-xs transition-colors cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setVariantOverrideImage(null);
                            setActiveMediaIndex((prev) => (prev + 1) % product.images.length);
                          }}
                          aria-label="Gambar berikutnya"
                          className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/90 hover:bg-white border border-slate-200 text-slate-700 flex items-center justify-center shadow-xs transition-colors cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                        <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-slate-900/70 text-white text-xs font-mono tabular-nums">
                          {activeMediaIndex + 1} / {product.images.length}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Thumbnails Strip */}
                  {(product.images.length > 0 || product.video?.url) && (
                    <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
                      {product.video?.url && (
                        <button
                          type="button"
                          onClick={() => {
                            setVariantOverrideImage(null);
                            setShowVideoMode(true);
                          }}
                          className={`relative w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 bg-slate-900 flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer ${
                            showVideoMode ? 'border-[#5b50e5]' : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          {product.video.posterUrl && (
                            <img
                              src={buildProxyUrl(product.video.posterUrl)}
                              alt="Video Produk"
                              referrerPolicy="no-referrer"
                              className="absolute inset-0 w-full h-full object-cover opacity-60"
                            />
                          )}
                          <Play className="w-4 h-4 text-white relative z-10 fill-white" />
                          <span className="text-[10px] font-semibold text-white relative z-10">Video</span>
                        </button>
                      )}

                      {product.thumbnails.map((thumb, idx) => {
                        const src = buildProxyUrl(thumb);
                        const isSelected = !showVideoMode && !variantOverrideImage && activeMediaIndex === idx;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setVariantOverrideImage(null);
                              setShowVideoMode(false);
                              setActiveMediaIndex(idx);
                            }}
                            className={`w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 bg-white transition-all cursor-pointer ${
                              isSelected ? 'border-[#5b50e5]' : 'border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            <img
                              src={src}
                              alt={`Thumbnail ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Right Column: Contiguous Product Info Module */}
                <div className="lg:col-span-7 space-y-5">
                  {/* Category Trail & Quick Identifiers */}
                  <div className="space-y-2">
                    {product.categories.length > 0 && (
                      <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                        {product.categories.map((cat, idx) => (
                          <React.Fragment key={cat}>
                            {idx > 0 && <span aria-hidden="true">/</span>}
                            <span>{cat}</span>
                          </React.Fragment>
                        ))}
                      </div>
                    )}

                    <h1 className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
                      {product.title}
                    </h1>

                    {/* Clean unboxed typographic metadata line */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-slate-600 tabular-nums pt-0.5">
                      {product.rating > 0 && (
                        <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                          {product.rating.toFixed(1)}
                          {product.reviewCount > 0 && (
                            <span className="font-normal text-slate-500">
                              ({product.reviewCount.toLocaleString('id-ID')} ulasan)
                            </span>
                          )}
                        </span>
                      )}
                      {product.soldCount > 0 && (
                        <>
                          {product.rating > 0 && <span className="text-slate-300" aria-hidden="true">·</span>}
                          <span>Terjual {product.soldCountDisplay}</span>
                        </>
                      )}
                      {(matchedSku ? matchedSku.stock : product.totalStock) > 0 && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">·</span>
                          <span>
                            Stok {(matchedSku ? matchedSku.stock : product.totalStock).toLocaleString('id-ID')}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Pricing Block */}
                  <div className="py-4 border-y border-slate-100 space-y-1.5">
                    <div className="flex flex-wrap items-baseline gap-3 tabular-nums">
                      <span className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                        {matchedSku
                          ? `${matchedSku.price.currencySymbol}${matchedSku.price.salePriceFormat}`
                          : product.price.realPrice}
                      </span>

                      {(matchedSku?.price.originPriceFormat || product.price.originalPrice) && (
                        <span className="text-sm text-slate-400 line-through">
                          {matchedSku?.price.originPriceFormat
                            ? `${matchedSku.price.currencySymbol}${matchedSku.price.originPriceFormat}`
                            : product.price.originalPrice}
                        </span>
                      )}

                      {(matchedSku?.price.discountFormat || product.price.discount) && (
                        <span className="text-xs font-semibold text-rose-600">
                          {matchedSku?.price.discountFormat
                            ? `Hemat ${matchedSku.price.discountFormat}`
                            : product.price.discount}
                        </span>
                      )}
                    </div>

                    {product.price.isIntervalPrice &&
                      product.price.minSkuPrice &&
                      product.price.maxSkuPrice &&
                      product.price.minSkuPrice !== product.price.maxSkuPrice && (
                        <p className="text-xs text-slate-500 tabular-nums">
                          Rentang harga varian: {product.price.currencySymbol}
                          {product.price.minSkuPrice} – {product.price.currencySymbol}
                          {product.price.maxSkuPrice}
                        </p>
                      )}
                  </div>

                  {/* Interactive Variant Selectors */}
                  {product.saleProps.length > 0 && (
                    <div className="space-y-4">
                      {product.saleProps.map((prop) => {
                        const selectedId = selectedProps[prop.propId];
                        const selectedVal = prop.values.find((v) => v.propValueId === selectedId);
                        return (
                          <div key={prop.propId} className="space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-semibold text-slate-700">
                                {prop.propName}
                                {selectedVal ? `: ${selectedVal.propValue}` : ''}
                              </span>
                              <span className="text-slate-400 tabular-nums">
                                {prop.values.length} pilihan
                              </span>
                            </div>

                            <div className="flex flex-wrap gap-2">
                              {prop.values.map((val) => {
                                const isActive = selectedId === val.propValueId;
                                return (
                                  <button
                                    key={val.propValueId}
                                    type="button"
                                    onClick={() => {
                                      setSelectedProps((prev) => ({
                                        ...prev,
                                        [prop.propId]: val.propValueId,
                                      }));
                                      if (val.imageUrl) {
                                        setShowVideoMode(false);
                                        setVariantOverrideImage(val.imageUrl);
                                      }
                                    }}
                                    className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-2 transition-all cursor-pointer ${
                                      isActive
                                        ? 'border-[#5b50e5] bg-indigo-50/70 text-[#5b50e5] font-semibold'
                                        : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                                    }`}
                                  >
                                    {val.thumbUrl && (
                                      <img
                                        src={buildProxyUrl(val.thumbUrl)}
                                        alt={val.propValue}
                                        referrerPolicy="no-referrer"
                                        className="w-5 h-5 rounded object-cover shrink-0"
                                      />
                                    )}
                                    <span className="whitespace-nowrap">{val.propValue}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Product ID, Link & Copy Actions */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    {product.productId && (
                      <button
                        type="button"
                        onClick={() => handleCopy(product.productId, 'id')}
                        className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-mono tabular-nums flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Hash className="w-3.5 h-3.5 text-slate-400" />
                        <span>ID: {product.productId}</span>
                        {copiedKey === 'id' ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5 text-slate-400" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => handleCopy(product.title, 'title')}
                      className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copiedKey === 'title' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-slate-400" />
                      )}
                      <span>{copiedKey === 'title' ? 'Judul Disalin' : 'Salin Judul'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleCopy(product.canonicalUrl, 'url')}
                      className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copiedKey === 'url' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-slate-400" />
                      )}
                      <span>{copiedKey === 'url' ? 'Link Disalin' : 'Salin Link'}</span>
                    </button>

                    <a
                      href={product.semanticUrl || product.canonicalUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                      <span>Buka Halaman Asli</span>
                    </a>
                  </div>

                  {/* Seller & Logistic Summary */}
                  {(product.seller || product.logistic) && (
                    <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                      {product.seller && (
                        <div className="flex items-center gap-3">
                          {product.seller.avatarUrl ? (
                            <img
                              src={buildProxyUrl(product.seller.avatarUrl)}
                              alt={product.seller.name}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-full object-cover border border-slate-200 shrink-0"
                            />
                          ) : (
                            <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
                              <Store className="w-4 h-4" />
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">{product.seller.name}</p>
                            <p className="text-slate-500 tabular-nums mt-0.5 truncate">
                              {product.seller.rating ? `Rating toko ${product.seller.rating}` : 'Toko Terverifikasi'}
                              {product.seller.productCount ? ` · ${product.seller.productCount} produk` : ''}
                            </p>
                          </div>
                        </div>
                      )}

                      {product.logistic && (
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
                            <Truck className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="font-semibold text-slate-900 truncate">
                              {product.logistic.freeShipping
                                ? 'Gratis Ongkir'
                                : product.logistic.shippingFeeText || product.logistic.deliveryName || 'Pengiriman Standar'}
                            </p>
                            <p className="text-slate-500 mt-0.5 truncate">
                              {product.logistic.deliveryName || 'Pengiriman'}
                              {product.logistic.leadTime ? ` · Estimasi ${product.logistic.leadTime}` : ''}
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                </div>
              </div>
            </div>

            {/* Secondary Section: Tabs for Description, Specifications, Reviews, SKUs */}
            <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-7 shadow-sm space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setDetailTab('desc')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      detailTab === 'desc'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Deskripsi
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab('specs')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      detailTab === 'specs'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Spesifikasi ({product.specifications.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab('reviews')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      detailTab === 'reviews'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Ulasan ({product.reviews.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDetailTab('skus')}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                      detailTab === 'skus'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Daftar SKU ({product.skus.length})
                  </button>
                </div>

                {detailTab === 'desc' && product.descriptionText && (
                  <button
                    type="button"
                    onClick={() => handleCopy(product.descriptionText, 'desc')}
                    className="px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {copiedKey === 'desc' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 text-slate-400" />
                    )}
                    <span>{copiedKey === 'desc' ? 'Deskripsi Disalin' : 'Salin Deskripsi'}</span>
                  </button>
                )}
              </div>

              {/* Tab Content: Description */}
              {detailTab === 'desc' && (
                <div className="space-y-4">
                  {product.descriptionBlocks.length > 0 ? (
                    <div className="space-y-3 text-xs sm:text-sm text-slate-700 leading-relaxed max-w-4xl">
                      {product.descriptionBlocks.map((block, idx) =>
                        block.type === 'text' && block.text ? (
                          <p key={idx} className="whitespace-pre-line">
                            {block.text}
                          </p>
                        ) : block.type === 'image' && block.imageUrl ? (
                          <img
                            key={idx}
                            src={buildProxyUrl(block.imageUrl)}
                            alt={`Detail produk ${idx + 1}`}
                            referrerPolicy="no-referrer"
                            className="rounded-xl border border-slate-200 max-h-96 object-contain"
                          />
                        ) : null
                      )}
                    </div>
                  ) : product.descriptionText ? (
                    <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line max-w-4xl">
                      {product.descriptionText}
                    </p>
                  ) : (
                    <p className="text-xs sm:text-sm text-slate-500">
                      Deskripsi lengkap belum tersedia untuk produk ini.
                    </p>
                  )}
                </div>
              )}

              {/* Tab Content: Specifications */}
              {detailTab === 'specs' && (
                <div>
                  {product.specifications.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 divide-y divide-slate-100">
                      {product.specifications.map((spec, idx) => (
                        <div
                          key={idx}
                          className="py-3 flex items-baseline justify-between gap-4 text-xs sm:text-sm"
                        >
                          <span className="text-slate-500 shrink-0">{spec.name}</span>
                          <span className="font-semibold text-slate-900 text-right">{spec.value}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs sm:text-sm text-slate-500">
                      Spesifikasi produk tidak dicantumkan oleh penjual.
                    </p>
                  )}
                </div>
              )}

              {/* Tab Content: Reviews */}
              {detailTab === 'reviews' && (
                <div className="divide-y divide-slate-100">
                  {product.reviews.length > 0 ? (
                    product.reviews.map((rev) => (
                      <div key={rev.reviewId} className="py-4 first:pt-0 last:pb-0 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2.5">
                            {rev.reviewerAvatar ? (
                              <img
                                src={buildProxyUrl(rev.reviewerAvatar)}
                                alt={rev.reviewerName}
                                referrerPolicy="no-referrer"
                                className="w-7 h-7 rounded-full object-cover border border-slate-200"
                              />
                            ) : (
                              <div className="w-7 h-7 rounded-full bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-600">
                                {rev.reviewerName.charAt(0)}
                              </div>
                            )}
                            <div>
                              <p className="text-xs font-semibold text-slate-900">
                                {rev.reviewerName}
                                {rev.isVerifiedPurchase && (
                                  <span className="text-slate-400 font-normal ml-2">· Pembelian Terverifikasi</span>
                                )}
                              </p>
                              {rev.skuName && (
                                <p className="text-[11px] text-slate-500">Varian: {rev.skuName}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-0.5 text-amber-500 shrink-0">
                            {Array.from({ length: 5 }).map((_, i) => (
                              <Star
                                key={i}
                                className={`w-3.5 h-3.5 ${
                                  i < rev.rating ? 'fill-amber-500 text-amber-500' : 'text-slate-200'
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        {rev.reviewText && (
                          <p className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                            {rev.reviewText}
                          </p>
                        )}
                      </div>
                    ))
                  ) : (
                    <p className="text-xs sm:text-sm text-slate-500">
                      Belum ada ulasan pembeli yang dimuat untuk produk ini.
                    </p>
                  )}
                </div>
              )}

              {/* Tab Content: SKU Matrix */}
              {detailTab === 'skus' && (
                <div className="space-y-4">
                  {product.skus.length > 0 ? (
                    <>
                      <div className="flex items-center justify-between gap-3">
                        <input
                          type="text"
                          value={skuSearch}
                          onChange={(e) => setSkuSearch(e.target.value)}
                          placeholder="Cari varian atau SKU ID..."
                          className="w-full max-w-xs h-9 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#5b50e5]"
                        />
                        <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                          {filteredSkus.length} dari {product.skus.length} SKU
                        </span>
                      </div>

                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs sm:text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 text-slate-500 text-xs">
                              <th className="py-2.5 pr-4 font-semibold">Varian</th>
                              <th className="py-2.5 pr-4 font-semibold">SKU ID</th>
                              <th className="py-2.5 pr-4 font-semibold text-right">Harga</th>
                              <th className="py-2.5 pr-4 font-semibold text-right">Harga Asli</th>
                              <th className="py-2.5 font-semibold text-right">Stok</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 tabular-nums">
                            {filteredSkus.map((sku) => (
                              <tr key={sku.skuId} className="hover:bg-slate-50/70 transition-colors">
                                <td className="py-2.5 pr-4 font-medium text-slate-900">
                                  {sku.props.map((p) => p.propValue).join(' · ') || 'Standar'}
                                </td>
                                <td className="py-2.5 pr-4 font-mono text-xs text-slate-500">
                                  {sku.skuId}
                                </td>
                                <td className="py-2.5 pr-4 text-right font-semibold text-slate-900">
                                  {sku.price.currencySymbol}
                                  {sku.price.salePriceFormat}
                                </td>
                                <td className="py-2.5 pr-4 text-right text-slate-400 line-through">
                                  {sku.price.originPriceFormat
                                    ? `${sku.price.currencySymbol}${sku.price.originPriceFormat}`
                                    : '—'}
                                </td>
                                <td className="py-2.5 text-right font-medium text-slate-700">
                                  {sku.stock.toLocaleString('id-ID')}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : (
                    <p className="text-xs sm:text-sm text-slate-500">
                      Data varian SKU tidak tersedia.
                    </p>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Recent Product History */}
      {history.length > 0 && (
        <div className="bg-white border border-slate-200/80 rounded-2xl p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-2">
              <History className="w-4 h-4 text-[#5b50e5]" />
              <span>Riwayat Produk Dilihat</span>
            </h3>
            <button
              type="button"
              onClick={() => {
                setHistory([]);
                localStorage.removeItem(LOCAL_HISTORY_KEY);
              }}
              className="text-xs text-slate-500 hover:text-rose-600 transition-colors flex items-center gap-1 font-medium cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Riwayat</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {history.map((item) => (
              <button
                key={item.productId}
                type="button"
                onClick={() => {
                  setProduct(item);
                  setInput(item.canonicalUrl || item.productId);
                  setActiveMediaIndex(0);
                  setShowVideoMode(false);
                  setVariantOverrideImage(null);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="text-left group rounded-xl bg-slate-50 hover:bg-white border border-slate-200/80 hover:border-[#5b50e5] p-2.5 transition-all cursor-pointer flex flex-col gap-2"
              >
                <div className="aspect-square rounded-lg overflow-hidden bg-white border border-slate-100">
                  {item.images[0] ? (
                    <img
                      src={buildProxyUrl(item.images[0])}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-300">
                      <Package className="w-6 h-6" />
                    </div>
                  )}
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-slate-900 line-clamp-2 leading-snug">
                    {item.title}
                  </p>
                  <p className="text-xs font-bold text-[#5b50e5] tabular-nums">
                    {item.price.realPrice}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
