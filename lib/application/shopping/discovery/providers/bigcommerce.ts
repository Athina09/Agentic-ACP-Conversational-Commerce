import {
  bigCommerceConfigured,
  searchBigCommerceCatalog,
} from "@/lib/infrastructure/merchants/bigcommerce";
import type { ProductProvider, ProductSearchQuery } from "@/lib/application/shopping/discovery/types";

export const bigCommerceProvider: ProductProvider = {
  id: "bigcommerce",
  enabled: () => bigCommerceConfigured(),
  async search(input: ProductSearchQuery) {
    return searchBigCommerceCatalog({
      keywords: input.query,
      category: input.constraints.category,
      maxPrice: input.constraints.maxPrice,
    });
  },
};
