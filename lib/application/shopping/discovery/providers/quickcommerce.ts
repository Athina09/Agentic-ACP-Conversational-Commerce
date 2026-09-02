import {
  quickCommerceConfigured,
  searchQuickCommerceCatalog,
} from "@/lib/infrastructure/merchants/quickcommerce";
import type { ProductProvider, ProductSearchQuery } from "@/lib/application/shopping/discovery/types";

export const quickCommerceProvider: ProductProvider = {
  id: "quickcommerce",
  enabled: () => quickCommerceConfigured(),
  timeoutMs: 12_000,
  async search(input: ProductSearchQuery) {
    return searchQuickCommerceCatalog(input.constraints);
  },
};
