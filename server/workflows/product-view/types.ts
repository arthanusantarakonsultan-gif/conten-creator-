export interface ProductViewRequest {
  input: string;
}

export interface ProductPriceInfo {
  realPrice: string;
  originalPrice?: string;
  discount?: string;
  currency: string;
  currencySymbol: string;
  minSkuPrice?: string;
  maxSkuPrice?: string;
  minSkuOriginalPrice?: string;
  isIntervalPrice?: boolean;
}

export interface ProductSalePropValue {
  propValueId: string;
  propValue: string;
  imageUrl?: string;
  thumbUrl?: string;
}

export interface ProductSaleProp {
  propId: string;
  propName: string;
  hasImage: boolean;
  values: ProductSalePropValue[];
}

export interface ProductSkuItem {
  skuId: string;
  salePropValueIds: string;
  stock: number;
  purchaseLimit?: number;
  price: {
    salePriceFormat: string;
    originPriceFormat?: string;
    discountFormat?: string;
    currencySymbol: string;
    salePriceDecimal?: string;
    originPriceDecimal?: string;
  };
  props: Array<{
    propId: string;
    propName: string;
    propValueId: string;
    propValue: string;
  }>;
}

export interface ProductSpecification {
  name: string;
  value: string;
}

export interface ProductDescriptionBlock {
  type: 'text' | 'image';
  text?: string;
  imageUrl?: string;
}

export interface ProductReviewItem {
  reviewId: string;
  rating: number;
  reviewerName: string;
  reviewerAvatar?: string;
  reviewText: string;
  isVerifiedPurchase?: boolean;
  reviewTime?: string;
  skuName?: string;
}

export interface ProductSellerInfo {
  sellerId: string;
  name: string;
  avatarUrl?: string;
  rating?: string;
  productCount?: string | number;
  soldCount?: string | number;
  followersCount?: string;
  shopLink?: string;
}

export interface ProductLogisticInfo {
  deliveryName?: string;
  leadTime?: string;
  shippingFeeText?: string;
  freeShipping?: boolean;
  shipFrom?: string;
}

export interface ProductVideoInfo {
  url: string;
  posterUrl?: string;
  duration?: number;
  width?: number;
  height?: number;
}

export interface ProductViewData {
  productId: string;
  platform: 'tokopedia_shop' | 'tiktok_shop' | 'tokopedia' | 'unknown';
  inputType: 'url' | 'product_id';
  canonicalUrl: string;
  semanticUrl?: string;
  title: string;
  price: ProductPriceInfo;
  soldCount: number;
  soldCountDisplay: string;
  totalStock: number;
  rating: number;
  reviewCount: number;
  categories: string[];
  images: string[];
  thumbnails: string[];
  video?: ProductVideoInfo;
  saleProps: ProductSaleProp[];
  skus: ProductSkuItem[];
  specifications: ProductSpecification[];
  descriptionText: string;
  descriptionBlocks: ProductDescriptionBlock[];
  logistic?: ProductLogisticInfo;
  seller?: ProductSellerInfo;
  reviews: ProductReviewItem[];
  fetchedAt: string;
}
