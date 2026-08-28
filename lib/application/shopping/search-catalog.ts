import type { Product } from "@/lib/domain/product";
import { isPurchasable } from "@/lib/domain/product";
import { rememberProducts } from "@/lib/infrastructure/persistence/catalog";
import { keepRelevantProducts } from "@/lib/domain/shopping/bind-intent";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { hasServerLlmKey } from "@/lib/infrastructure/llm/keys";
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
  quickCommerceConfigured: boolean;
};

function emptyMeta(extra?: Partial<CatalogSearchMeta>): CatalogSearchMeta {
  return {
    merchants: [],
    usedDummyJson: false,
    usedLocal: false,
    usedAmazon: false,
    usedBigCommerce: false,
    usedQuickCommerce: false,
    openaiIntent: hasServerLlmKey(),
    quickCommerceConfigured: quickCommerceConfigured(),
    ...extra,
  };
}

/**
 * All shop / discover / UCP catalog search goes through Quick Commerce API only.
 * No local JSON, DummyJSON, Amazon Creators, BigCommerce, or remote UCP merge.
 */
export async function searchMerchantCatalog(
  constraints: ConstraintSet
): Promise<{ products: Product[]; meta: CatalogSearchMeta }> {
  if (!quickCommerceConfigured()) {
    return {
      products: [],
      meta: emptyMeta({
        merchants: [
          {
            origin: "https://api.quickcommerceapi.com",
            name: "Quick Commerce",
            ok: false,
            error: "Set QUICKCOMMERCE_ENABLED=true and QUICKCOMMERCE_API_KEY.",
          },
        ],
      }),
    };
  }

  const quickcommerce = await searchQuickCommerceCatalog(constraints);
  rememberProducts(quickcommerce);

  const boundLive = keepRelevantProducts(quickcommerce, constraints);
  if (boundLive.length > 0) {
    rememberProducts(boundLive);
    return {
      products: boundLive,
      meta: emptyMeta({ usedQuickCommerce: true, quickCommerceConfigured: true }),
    };
  }

  const live = quickcommerce.filter(isPurchasable);
  rememberProducts(live);
  return {
    products: live,
    meta: emptyMeta({
      usedQuickCommerce: live.length > 0,
      quickCommerceConfigured: true,
    }),
  };
}
