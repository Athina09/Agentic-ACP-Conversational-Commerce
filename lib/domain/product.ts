export type ProductVariant = {
  type: "size" | "color";
  options: string[];
};

export type Product = {
  id: string;
  name: string;
  category: string;
  price: number;
  mrp: number;
  occasion_tags: string[];
  description: string;
  image_url: string;
  stock: number;
  delivery_days: number;
  eta?: string;
  rating: number;
  review_count: number;
  reviews?: string[];
  cod: boolean;
  ships_from: string;
  variants: ProductVariant[];
  source?: "local" | "dummyjson" | "ucp" | "amazon" | "bigcommerce" | "quickcommerce" | "websearch" | "scrape";
  merchant?: string;
  brand?: string;
  /** Direct store listing URL when available (Quick Commerce deeplink). */
  deeplink?: string;
  /** Alias of deeplink for multi-source discovery. */
  productUrl?: string;
  availability?: string;
  color?: string;
  size?: string;
  variant?: string;
  attributes?: Record<string, string>;
};

export type ProductFilters = {
  maxPrice?: number;
  category?: string;
  occasion?: string;
  inStockOnly?: boolean;
  useCase?: string;
  compatibility?: string[];
};

export type SelectedProduct = {
  productId: string;
  product: Product;
  selectedVariants: Record<string, string>;
  quantity: number;
};

export function isPurchasable(product: Product) {
  return product.stock > 0 && product.price > 0;
}

export function getDefaultVariants(product: Product): Record<string, string> {
  const initial: Record<string, string> = {};
  for (const variant of product.variants ?? []) {
    if (variant.options && variant.options.length > 0) {
      initial[variant.type] = variant.options[0];
    }
  }
  return initial;
}
