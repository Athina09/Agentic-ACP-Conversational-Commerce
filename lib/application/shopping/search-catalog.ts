import type { Product } from "@/lib/domain/product";
import {
  getLocalProducts,
  rememberProducts,
} from "@/lib/infrastructure/persistence/catalog";
import { keepRelevantProducts } from "@/lib/domain/shopping/bind-intent";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { catalogSearchQuery } from "@/lib/domain/shopping/search-query";
import { hasServerLlmKey } from "@/lib/infrastructure/llm/keys";
import {
  fetchDummyJsonProducts,
  merchantSearchTerms,
} from "@/lib/infrastructure/merchants/dummyjson";
import { searchRemoteUcpMerchants } from "@/lib/infrastructure/ucp/remote-merchants";
import { searchAmazonCatalog, amazonCreatorsConfigured } from "@/lib/infrastructure/merchants/amazon";
import {
  searchBigCommerceCatalog,
  bigCommerceConfigured,
} from "@/lib/infrastructure/merchants/bigcommerce";
import {
  searchQuickCommerceCatalog,
  quickCommerceConfigured,
} from "@/lib/infrastructure/merchants/quickcommerce";

export type CatalogSearchMeta = {
  merchants: { origin: string; name: string; ok: boolean; error?: string }[];
  usedDummyJson: boolean;
  usedLocal: boolean;
  usedAmazon: boolean;
  usedBigCommerce: boolean;
  usedQuickCommerce: boolean;
  openaiIntent: boolean;
};

export async function searchMerchantCatalog(
  constraints: ConstraintSet
): Promise<{ products: Product[]; meta: CatalogSearchMeta }> {
  const query = catalogSearchQuery(constraints);
  const quickcommerce = await searchQuickCommerceCatalog(constraints);
  rememberProducts(quickcommerce);

  if (quickCommerceConfigured()) {
    const bound = keepRelevantProducts(quickcommerce, constraints);
    if (bound.length > 0) {
      rememberProducts(bound);
      return {
        products: bound,
        meta: {
          merchants: [],
          usedDummyJson: false,
          usedLocal: false,
          usedAmazon: false,
          usedBigCommerce: false,
          usedQuickCommerce: true,
          openaiIntent: hasServerLlmKey(),
        },
      };
    }

    const localBound = keepRelevantProducts(getLocalProducts(), constraints);
    rememberProducts(localBound);
    return {
      products: localBound,
      meta: {
        merchants: [],
        usedDummyJson: false,
        usedLocal: localBound.length > 0,
        usedAmazon: false,
        usedBigCommerce: false,
        usedQuickCommerce: false,
        openaiIntent: hasServerLlmKey(),
      },
    };
  }

  const allowDummy = process.env.CATALOG_PROVIDER === "dummyjson";
  const [remote, dummy, amazon, bigcommerce] = await Promise.all([
    searchRemoteUcpMerchants(query),
    allowDummy
      ? fetchDummyJsonProducts(merchantSearchTerms(query, constraints.category))
      : Promise.resolve([] as Product[]),
    searchAmazonCatalog({
      keywords: query,
      category: constraints.category,
      maxPrice: constraints.maxPrice,
    }),
    searchBigCommerceCatalog({
      keywords: query,
      category: constraints.category,
      maxPrice: constraints.maxPrice,
    }),
  ]);
  rememberProducts([...remote.products, ...dummy, ...amazon, ...bigcommerce]);

  const local = getLocalProducts();
  const merged = new Map<string, Product>();
  for (const product of [
    ...quickcommerce,
    ...bigcommerce,
    ...amazon,
    ...remote.products,
    ...dummy,
    ...local,
  ]) {
    merged.set(product.id, product);
  }

  return {
    products: Array.from(merged.values()),
    meta: {
      merchants: remote.merchants,
      usedDummyJson: allowDummy && dummy.length > 0,
      usedLocal: true,
      usedAmazon: amazonCreatorsConfigured() && amazon.length > 0,
      usedBigCommerce: bigCommerceConfigured() && bigcommerce.length > 0,
      usedQuickCommerce: quickCommerceConfigured() && quickcommerce.length > 0,
      openaiIntent: hasServerLlmKey(),
    },
  };
}
