import productsData from "@/data/products.json";
import type { Product, ProductFilters } from "@/lib/domain/product";
import { matchesCategory } from "@/lib/domain/taxonomy";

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
      !matchesCategory(
        product.category,
        `${product.name} ${product.description}`,
        filters.category
      )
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
