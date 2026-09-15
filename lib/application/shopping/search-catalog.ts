import type { Product } from "@/lib/domain/product";
import { rememberProducts, getLocalProducts } from "@/lib/infrastructure/persistence/catalog";
import { keepRelevantProducts } from "@/lib/domain/shopping/bind-intent";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { hasServerLlmKey } from "@/lib/infrastructure/llm/keys";
import { quickCommerceConfigured } from "@/lib/infrastructure/merchants/quickcommerce";
import { isTopPlatform } from "@/lib/merchants/top-platforms";
import { searchProducts } from "@/lib/application/shopping/discovery/search-products";
import type { DiscoveryMeta } from "@/lib/application/shopping/discovery/types";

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
  usedWebSearch?: boolean;
};

function toCatalogMeta(meta: DiscoveryMeta): CatalogSearchMeta {
  return {
    merchants: meta.merchants,
    usedDummyJson: meta.usedDummyJson,
    usedLocal: meta.usedLocal,
    usedAmazon: meta.usedAmazon,
    usedBigCommerce: meta.usedBigCommerce,
    usedQuickCommerce: meta.usedQuickCommerce,
    openaiIntent: meta.openaiIntent || hasServerLlmKey(),
    quickCommerceConfigured: meta.quickCommerceConfigured,
    platformRestricted: meta.platformRestricted,
    platformNote: meta.platformNote,
    usedWebSearch: meta.usedWebSearch,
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
      product.source === "quickcommerce" ||
      product.source === "local" ||
      product.source === "dummyjson" ||
      product.source === "amazon" ||
      product.source === "bigcommerce" ||
      product.source === "websearch" ||
      product.source === "scrape" ||
      product.source === "ucp"
  );

  if (restricted.length > 0) {
    const droppedAny = restricted.length < products.length;
    return {
      products: restricted,
      platformRestricted: droppedAny,
      platformNote: droppedAny
        ? "Results were restricted to trusted merchants and product APIs."
        : undefined,
    };
  }

  return {
    products,
    platformRestricted: true,
    platformNote:
      "Fewer results available within top platforms; showing available matches with standard platform notice.",
  };
}

export async function searchMerchantCatalog(
  constraints: ConstraintSet
): Promise<{ products: Product[]; meta: CatalogSearchMeta }> {
  try {
    const searched = await searchProducts({ constraints });
    const { products, platformRestricted, platformNote } = filterToTopPlatforms(searched.products);
    if (products.length > 0) {
      rememberProducts(products);
      return {
        products,
        meta: toCatalogMeta({
          ...searched.meta,
          platformRestricted,
          platformNote,
        }),
      };
    }
    if (quickCommerceConfigured() || process.env.PRODUCT_DISCOVERY_MODE === "direct") {
      return {
        products: [],
        meta: toCatalogMeta({
          ...searched.meta,
          platformRestricted,
          platformNote,
        }),
      };
    }
  } catch {
    if (quickCommerceConfigured() || process.env.PRODUCT_DISCOVERY_MODE === "direct") {
      return {
        products: [],
        meta: {
          merchants: [],
          usedDummyJson: false,
          usedLocal: false,
          usedAmazon: false,
          usedBigCommerce: false,
          usedQuickCommerce: false,
          usedWebSearch: false,
          openaiIntent: hasServerLlmKey(),
          quickCommerceConfigured: true,
        },
      };
    }
  }

  const fallback = keepRelevantProducts(getLocalProducts(), constraints);
  if (fallback.length === 0) {
    return {
      products: [],
      meta: {
        merchants: [],
        usedDummyJson: false,
        usedLocal: false,
        usedAmazon: false,
        usedBigCommerce: false,
        usedQuickCommerce: false,
        usedWebSearch: false,
        openaiIntent: hasServerLlmKey(),
        quickCommerceConfigured: false,
      },
    };
  }
  const { products, platformRestricted, platformNote } = filterToTopPlatforms(fallback);
  return {
    products,
    meta: {
      merchants: [
        {
          origin: "local",
          name: "ACP Local Store",
          ok: true,
        },
      ],
      usedDummyJson: false,
      usedLocal: true,
      usedAmazon: false,
      usedBigCommerce: false,
      usedQuickCommerce: false,
      usedWebSearch: false,
      openaiIntent: hasServerLlmKey(),
      quickCommerceConfigured: quickCommerceConfigured(),
      platformRestricted,
      platformNote,
    },
  };
}
