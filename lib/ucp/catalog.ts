import {
  getLocalProducts,
  getProductById,
  rememberProducts,
  type Product,
} from "@/lib/catalog";
import { bindProductsToIntent } from "@/lib/agent/bind-intent";
import type { ConstraintSet } from "@/lib/agent/intent-parser";
import { catalogSearchQuery } from "@/lib/agent/search-query";
import {
  fetchDummyJsonProducts,
  merchantSearchTerms,
} from "@/lib/merchants/dummyjson";
import { searchRemoteUcpMerchants } from "@/lib/ucp/remote-merchants";
import { searchAmazonCatalog, amazonCreatorsConfigured } from "@/lib/merchants/amazon";
import {
  searchBigCommerceCatalog,
  bigCommerceConfigured,
} from "@/lib/merchants/bigcommerce";
import {
  searchQuickCommerceCatalog,
  quickCommerceConfigured,
} from "@/lib/merchants/quickcommerce";
import { UCP_VERSION } from "@/lib/ucp/types";

export type CatalogSearchMeta = {
  merchants: { origin: string; name: string; ok: boolean; error?: string }[];
  usedDummyJson: boolean;
  usedLocal: boolean;
  usedAmazon: boolean;
  usedBigCommerce: boolean;
  usedQuickCommerce: boolean;
  openaiIntent: boolean;
};

export type UcpCatalogSearchRequest = {
  query?: string;
  context?: {
    currency?: string;
    country?: string;
  };
  filters?: {
    categories?: string[];
    price?: { min?: number; max?: number };
  };
  pagination?: {
    cursor?: string;
    limit?: number;
  };
};

export type UcpCatalogProduct = {
  id: string;
  title: string;
  description: string;
  price: { amount: number; currency: string };
  mrp: { amount: number; currency: string };
  image_url: string;
  available: boolean;
  stock: number;
  category: string;
  rating: number;
  review_count: number;
  cod: boolean;
  ships_from: string;
  merchant?: string;
  source?: string;
};

export function toUcpProduct(product: Product): UcpCatalogProduct {
  return {
    id: product.id,
    title: product.name,
    description: product.description,
    price: { amount: Math.round(product.price * 100), currency: "INR" },
    mrp: { amount: Math.round(product.mrp * 100), currency: "INR" },
    image_url: product.image_url,
    available: product.stock > 0,
    stock: product.stock,
    category: product.category,
    rating: product.rating,
    review_count: product.review_count,
    cod: product.cod,
    ships_from: product.ships_from,
    merchant: product.merchant,
    source: product.source,
  };
}

export async function searchMerchantCatalog(
  constraints: ConstraintSet
): Promise<{ products: Product[]; meta: CatalogSearchMeta }> {
  const query = catalogSearchQuery(constraints);
  const quickcommerce = await searchQuickCommerceCatalog(constraints);
  rememberProducts(quickcommerce);

  if (quickCommerceConfigured()) {
    const localHits = bindProductsToIntent(getLocalProducts(), constraints);
    const boundLive = bindProductsToIntent(quickcommerce, constraints);
    const products = boundLive.length > 0 ? boundLive : localHits;
    rememberProducts(products);
    return {
      products,
      meta: {
        merchants: [],
        usedDummyJson: false,
        usedLocal: boundLive.length === 0 && localHits.length > 0,
        usedAmazon: false,
        usedBigCommerce: false,
        usedQuickCommerce: boundLive.length > 0,
        openaiIntent: Boolean(process.env.OPENAI_API_KEY),
      },
    };
  }

  const allowDummy = process.env.CATALOG_PROVIDER === "dummyjson";
  const remote = await searchRemoteUcpMerchants(query);
  rememberProducts(remote.products);

  let dummy: Product[] = [];
  if (allowDummy) {
    const terms = merchantSearchTerms(query, constraints.category);
    dummy = await fetchDummyJsonProducts(terms);
    rememberProducts(dummy);
  }

  const amazon = await searchAmazonCatalog({
    keywords: query,
    category: constraints.category,
    maxPrice: constraints.maxPrice,
  });
  rememberProducts(amazon);

  const bigcommerce = await searchBigCommerceCatalog({
    keywords: query,
    category: constraints.category,
    maxPrice: constraints.maxPrice,
  });
  rememberProducts(bigcommerce);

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
      openaiIntent: Boolean(process.env.OPENAI_API_KEY),
    },
  };
}

export async function searchCatalog(request: UcpCatalogSearchRequest) {
  const query = request.query?.trim() ?? "";
  const constraints: ConstraintSet = {
    rawUtterance: query || "popular",
    searchQuery: query || "popular",
    category: request.filters?.categories?.[0],
    maxPrice:
      typeof request.filters?.price?.max === "number"
        ? Math.round(request.filters.price.max / 100)
        : undefined,
  };

  const { products } = await searchMerchantCatalog(constraints);
  const limit = Math.min(request.pagination?.limit ?? 10, 24);
  const filtered = products.filter((product) => {
    if (request.filters?.categories?.length) {
      if (!request.filters.categories.includes(product.category)) {
        return false;
      }
    }
    if (
      typeof request.filters?.price?.max === "number" &&
      product.price * 100 > request.filters.price.max
    ) {
      return false;
    }
    if (
      typeof request.filters?.price?.min === "number" &&
      product.price * 100 < request.filters.price.min
    ) {
      return false;
    }
    return true;
  });

  return {
    ucp: { version: UCP_VERSION },
    products: filtered.slice(0, limit).map(toUcpProduct),
    pagination: {
      has_next_page: filtered.length > limit,
      total_count: filtered.length,
    },
  };
}

export function lookupCatalog(ids: string[]) {
  const products = ids
    .map((id) => getProductById(id))
    .filter((product): product is Product => Boolean(product));

  return {
    ucp: { version: UCP_VERSION },
    products: products.map(toUcpProduct),
  };
}
