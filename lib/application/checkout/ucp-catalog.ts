import type { Product } from "@/lib/domain/product";
import { getProductById } from "@/lib/infrastructure/persistence/catalog";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { searchMerchantCatalog } from "@/lib/application/shopping/search-catalog";
import {
  type UcpCatalogProduct,
  type UcpCatalogSearchRequest,
} from "@/lib/domain/checkout/catalog";
import { UCP_VERSION } from "@/lib/domain/checkout/types";

export type { UcpCatalogProduct, UcpCatalogSearchRequest };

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
  const limit = Math.min(request.pagination?.limit ?? 5, 5);
  const filtered = products.filter((product) => {
    if (product.stock <= 0 || product.price <= 0) return false;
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
