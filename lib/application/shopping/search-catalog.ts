import type { Product } from "@/lib/domain/product";
import { isPurchasable } from "@/lib/domain/product";
import { rememberProducts, getLocalProducts } from "@/lib/infrastructure/persistence/catalog";
import { keepRelevantProducts } from "@/lib/domain/shopping/bind-intent";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { hasServerLlmKey } from "@/lib/infrastructure/llm/keys";
import {
  searchQuickCommerceCatalog,
  quickCommerceConfigured,
} from "@/lib/infrastructure/merchants/quickcommerce";
import { isTopPlatform } from "@/lib/merchants/top-platforms";

export type CatalogSearchMeta = {
  merchants: { origin: string; name: string; ok: boolean; error?: string }[];
  usedDummyJson: boolean;
  usedLocal: boolean;
  usedAmazon: boolean;
  usedBigCommerce: boolean;
  usedQuickCommerce: boolean;
  openaiIntent: boolean;
  quickCommerceConfigured: boolean;
  platformRestricted?: boolean;
  platformNote?: string;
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

export function filterToTopPlatforms(products: Product[]): {
  products: Product[];
  platformRestricted: boolean;
  platformNote?: string;
} {
  if (products.length === 0) {
    return { products: [], platformRestricted: false };
  }

  const restricted = products.filter(
    (product) =>
      isTopPlatform(product.merchant) ||
      isTopPlatform(product.ships_from) ||
      product.source === "local"
  );

  if (restricted.length > 0) {
    const droppedAny = restricted.length < products.length;
    return {
      products: restricted,
      platformRestricted: droppedAny,
      platformNote: droppedAny
        ? "Results were restricted to the top 10 QuickCommerce platforms."
        : undefined,
    };
  }

  return {
    products,
    platformRestricted: true,
    platformNote:
      "Fewer results available within top 10 platforms; showing available matches with standard platform notice.",
  };
}

export async function searchMerchantCatalog(
  constraints: ConstraintSet
): Promise<{ products: Product[]; meta: CatalogSearchMeta }> {
  if (quickCommerceConfigured()) {
    try {
      const quickcommerce = await searchQuickCommerceCatalog(constraints);
      rememberProducts(quickcommerce);

      const boundLive = keepRelevantProducts(quickcommerce, constraints);
      if (boundLive.length > 0) {
        const { products, platformRestricted, platformNote } = filterToTopPlatforms(boundLive);
        rememberProducts(products);
        return {
          products,
          meta: emptyMeta({
            usedQuickCommerce: true,
            quickCommerceConfigured: true,
            platformRestricted,
            platformNote,
          }),
        };
      }

      const live = quickcommerce.filter(isPurchasable);
      if (live.length > 0) {
        const { products, platformRestricted, platformNote } = filterToTopPlatforms(live);
        rememberProducts(products);
        return {
          products,
          meta: emptyMeta({
            usedQuickCommerce: true,
            quickCommerceConfigured: true,
            platformRestricted,
            platformNote,
          }),
        };
      }
    } catch {
      /* fall through to local products */
    }
  }

  const local = keepRelevantProducts(getLocalProducts(), constraints);
  const fallback = local.length > 0 ? local : getLocalProducts().filter(isPurchasable);
  const { products, platformRestricted, platformNote } = filterToTopPlatforms(fallback);
  return {
    products,
    meta: emptyMeta({
      usedLocal: true,
      quickCommerceConfigured: quickCommerceConfigured(),
      platformRestricted,
      platformNote,
      merchants: [
        {
          origin: "local",
          name: "ACP Local Store",
          ok: true,
        },
      ],
    }),
  };
}
