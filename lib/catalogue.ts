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
  occasion_tags: string[];
  description: string;
  image_url: string;
  stock: number;
  delivery_days: number;
  variants: ProductVariant[];
}

export type ProductFilters = {
  maxPrice?: number;
  category?: string;
  occasion?: string;
  inStockOnly?: boolean;
  useCase?: string;
  compatibility?: string[];
  [key: string]: unknown;
};

const products = productsData as Product[];

function matchesOccasion(product: Product, occasion: string): boolean {
  const needle = occasion.trim().toLowerCase();
  if (!needle) return true;

  if (!product.occasion_tags || product.occasion_tags.length === 0) {
    return false;
  }

  return product.occasion_tags.some((tag) => {
    const haystack = tag.toLowerCase();
    return haystack === needle || haystack.includes(needle) || needle.includes(haystack);
  });
}

function matchesCategory(product: Product, targetCategory: string): boolean {
  const cat = targetCategory.trim().toLowerCase();
  if (!cat) return true;

  const prodCat = product.category.toLowerCase();
  if (prodCat === cat || prodCat.includes(cat) || cat.includes(prodCat)) {
    return true;
  }

  // Handle common synonyms/aliases (e.g. "bag" matching accessories with "bag" in name/desc)
  if (cat === "bag" || cat === "bags") {
    const text = `${product.name} ${product.description}`.toLowerCase();
    return text.includes("bag") || text.includes("daypack") || text.includes("duffel");
  }

  if (cat === "shoe" || cat === "shoes") {
    return prodCat === "footwear";
  }

  if (cat === "jacket" || cat === "jackets") {
    return prodCat === "outerwear";
  }

  return false;
}

/**
 * Filters products.json by category, maxPrice, occasion, and other constraints.
 */
export function searchProducts(filters: ProductFilters = {}): Product[] {
  return products.filter((product) => {
    if (filters.maxPrice !== undefined && product.price > filters.maxPrice) {
      return false;
    }

    if (filters.category && !matchesCategory(product, filters.category)) {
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

/**
 * Returns a single product by ID, or undefined if not found.
 */
export function getProduct(id: string): Product | undefined {
  return products.find((product) => product.id === id);
}

/**
 * Checks whether the stock count for a product covers the requested quantity.
 */
export function checkAvailability(id: string, qty: number = 1): boolean {
  const product = getProduct(id);
  if (!product) return false;
  return product.stock >= qty;
}

/**
 * Backward compatibility helper function.
 */
export function getProducts(filters: ProductFilters = {}): Product[] {
  return searchProducts(filters);
}
