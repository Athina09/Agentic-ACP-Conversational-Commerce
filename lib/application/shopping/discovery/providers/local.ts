import { getLocalProducts } from "@/lib/infrastructure/persistence/catalog";
import { keepRelevantProducts } from "@/lib/domain/shopping/bind-intent";
import type { ProductProvider, ProductSearchQuery } from "@/lib/application/shopping/discovery/types";

export const localCatalogProvider: ProductProvider = {
  id: "local",
  enabled: () => true,
  async search(input: ProductSearchQuery) {
    const bound = keepRelevantProducts(getLocalProducts(), input.constraints);
    return bound;
  },
};
