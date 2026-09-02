import { keepRelevantProducts } from "@/lib/domain/shopping/bind-intent";
import { isPurchasable, type Product } from "@/lib/domain/product";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { rememberProducts } from "@/lib/infrastructure/persistence/catalog";
import { searchProductsFromProviders } from "@/lib/application/shopping/discovery/aggregator";
import type { DiscoveryMeta } from "@/lib/application/shopping/discovery/types";

export type SearchProductsInput = {
  query?: string;
  filters?: {
    category?: string;
    maxPrice?: number;
    minPrice?: number;
    requestedCount?: number;
    brands?: string[];
    excludedBrands?: string[];
    colors?: string[];
  };
  requestedCount?: number;
  constraints: ConstraintSet;
  extraExclude?: string[];
};

export async function searchProducts(input: SearchProductsInput): Promise<{
  products: Product[];
  meta: DiscoveryMeta;
}> {
  const constraints: ConstraintSet = {
    ...input.constraints,
    searchQuery: input.query?.trim() || input.constraints.searchQuery,
    category: input.filters?.category ?? input.constraints.category,
    maxPrice: input.filters?.maxPrice ?? input.constraints.maxPrice,
    minPrice: input.filters?.minPrice ?? input.constraints.minPrice,
    requestedCount:
      input.requestedCount ?? input.filters?.requestedCount ?? input.constraints.requestedCount,
    brands: input.filters?.brands ?? input.constraints.brands,
    excludedBrands: input.filters?.excludedBrands ?? input.constraints.excludedBrands,
    colors: input.filters?.colors ?? input.constraints.colors,
  };

  const { products, meta } = await searchProductsFromProviders({
    constraints,
    extraExclude: input.extraExclude,
  });
  rememberProducts(products);
  const bound = keepRelevantProducts(products, constraints);
  const purchasable = (bound.length > 0 ? bound : products).filter(isPurchasable);
  rememberProducts(purchasable);
  return { products: purchasable, meta };
}

export { SEARCH_PRODUCTS_TOOL } from "@/lib/application/shopping/discovery/gemini-intent";
