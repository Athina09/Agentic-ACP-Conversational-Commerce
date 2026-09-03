import {
  fetchDummyJsonProducts,
  merchantSearchTerms,
} from "@/lib/infrastructure/merchants/dummyjson";
import { quickCommerceConfigured } from "@/lib/infrastructure/merchants/quickcommerce";
import type { ProductProvider, ProductSearchQuery } from "@/lib/application/shopping/discovery/types";

export const dummyJsonProvider: ProductProvider = {
  id: "dummyjson",
  enabled: () => !quickCommerceConfigured(),
  async search(input: ProductSearchQuery) {
    const terms = merchantSearchTerms(input.query, input.constraints.category);
    return fetchDummyJsonProducts({
      query: terms.query || input.query,
      categories: terms.categories,
    });
  },
};
