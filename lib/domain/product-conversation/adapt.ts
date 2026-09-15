/**
 * Adapt a guided-search `NormalizedProduct` to the shared `Product` shape the
 * chat surfaces use, so the same detail / compare modals work here.
 */

import type { Product } from "@/lib/domain/product";
import type { NormalizedProduct } from "@/lib/domain/product-conversation/types";

const PRODUCT_SOURCES = [
  "local",
  "dummyjson",
  "ucp",
  "amazon",
  "bigcommerce",
  "quickcommerce",
  "websearch",
  "scrape",
] as const;

export function normalizedToProduct(np: NormalizedProduct): Product {
  const source = (PRODUCT_SOURCES as readonly string[]).includes(np.source)
    ? (np.source as Product["source"])
    : "websearch";

  return {
    id: np.id,
    name: np.title,
    category: np.category ?? "shopping",
    price: np.price,
    mrp: np.originalPrice && np.originalPrice > np.price ? np.originalPrice : np.price,
    occasion_tags: [],
    description: np.description ?? np.title,
    image_url: np.imageUrl ?? "",
    stock: np.inStock === false ? 0 : 5,
    delivery_days: 4,
    eta: np.deliveryInformation || undefined,
    rating: np.rating ?? 0,
    review_count: np.reviewCount ?? 0,
    cod: false,
    ships_from: np.merchant,
    variants: [],
    source,
    merchant: np.merchant,
    brand: np.brand,
    deeplink: np.productUrl || undefined,
    productUrl: np.productUrl || undefined,
    availability: np.inStock === false ? "out_of_stock" : "in_stock",
    attributes: Object.fromEntries(
      Object.entries(np.attributes).map(([key, value]) => [key, String(value)])
    ),
  };
}
