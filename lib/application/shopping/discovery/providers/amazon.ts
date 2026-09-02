import {
  amazonCreatorsConfigured,
  searchAmazonCatalog,
} from "@/lib/infrastructure/merchants/amazon";
import type { ProductProvider, ProductSearchQuery } from "@/lib/application/shopping/discovery/types";

export const amazonProvider: ProductProvider = {
  id: "amazon",
  enabled: () => amazonCreatorsConfigured(),
  async search(input: ProductSearchQuery) {
    return searchAmazonCatalog({
      keywords: input.query,
      category: input.constraints.category,
      maxPrice: input.constraints.maxPrice,
    });
  },
};
