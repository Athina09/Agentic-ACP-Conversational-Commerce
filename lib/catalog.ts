import productsData from "@/data/products.json";

export type ProductVariant = {
  type: "size" | "color";
  options: string[];
};

export interface Product {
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
  cod: boolean;
  ships_from: string;
  variants: ProductVariant[];
  source?: "local" | "dummyjson" | "ucp" | "amazon" | "bigcommerce" | "quickcommerce";
  merchant?: string;
  brand?: string;
}

export type ProductFilters = {
  maxPrice?: number;
  category?: string;
  occasion?: string;
  inStockOnly?: boolean;
  useCase?: string;
  compatibility?: string[];
};

const products = (productsData as Product[]).map((product) => ({
  ...product,
  mrp: product.mrp ?? product.price,
  rating: product.rating ?? 4.2,
  review_count: product.review_count ?? 0,
  cod: product.cod ?? true,
  ships_from: product.ships_from ?? "India",
  source: product.source ?? "local",
  merchant: product.merchant ?? "ACP Mart India",
}));

type GlobalCatalog = typeof globalThis & {
  __liveCatalog?: Map<string, Product>;
};

function liveCatalog() {
  const g = globalThis as GlobalCatalog;
  if (!g.__liveCatalog) {
    g.__liveCatalog = new Map();
  }
  return g.__liveCatalog;
}

export function rememberProducts(next: Product[]) {
  const cache = liveCatalog();
  for (const product of next) {
    cache.set(product.id, product);
  }
}

function matchesOccasion(product: Product, occasion: string): boolean {
  const needle = occasion.trim().toLowerCase();
  if (!needle) return true;

  return product.occasion_tags.some((tag) => {
    const haystack = tag.toLowerCase();
    return haystack === needle || haystack.includes(needle) || needle.includes(haystack);
  });
}

export function getProductById(id: string): Product | undefined {
  return liveCatalog().get(id) ?? products.find((product) => product.id === id);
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

export function getLocalProducts(): Product[] {
  return products;
}

export function getProducts(filters: ProductFilters = {}): Product[] {
  const merged = new Map<string, Product>();
  for (const product of products) {
    merged.set(product.id, product);
  }
  for (const product of Array.from(liveCatalog().values())) {
    merged.set(product.id, product);
  }

  return Array.from(merged.values()).filter((product) => {
    if (filters.maxPrice !== undefined && product.price > filters.maxPrice) {
      return false;
    }

    if (
      filters.category &&
      product.category.toLowerCase() !== filters.category.trim().toLowerCase()
    ) {
      return false;
    }

    if (filters.occasion && !matchesOccasion(product, filters.occasion)) {
      return false;
    }

    if (filters.inStockOnly && product.stock <= 0) {
      return false;
    }

    return true;
  });
}

export function searchProducts(filters: ProductFilters = {}): Product[] {
  return getProducts(filters);
}

export function getProduct(id: string): Product | undefined {
  return getProductById(id);
}

export function checkAvailability(id: string, qty: number = 1): boolean {
  const product = getProductById(id);
  if (!product) return false;
  return product.stock >= qty;
}
