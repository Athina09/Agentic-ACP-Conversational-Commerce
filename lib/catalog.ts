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
};

const products = productsData as Product[];

function matchesOccasion(product: Product, occasion: string): boolean {
  const needle = occasion.trim().toLowerCase();
  if (!needle) return true;

  return product.occasion_tags.some((tag) => {
    const haystack = tag.toLowerCase();
    return haystack === needle || haystack.includes(needle) || needle.includes(haystack);
  });
}

export function getProducts(filters: ProductFilters = {}): Product[] {
  return products.filter((product) => {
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
