/**
 * Turn provider `Product`s into the shared `NormalizedProduct` model and group
 * identical items sold by multiple stores into one product with several
 * `offers` (never silently drop the alternative store).
 */

import type { Product } from "@/lib/domain/product";
import { normalizeProduct } from "@/lib/application/shopping/discovery/normalizer";
import type { NormalizedProduct, SellerOffer } from "@/lib/domain/product-conversation/types";

function safeUrl(raw: string | undefined): string {
  if (!raw) return "";
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.toString();
  } catch {
    return "";
  }
}

function canonicalName(product: Product): string {
  return `${product.brand ?? ""} ${product.name}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\b(the|and|with|for|men|women|mens|womens|unisex|buy|online|new)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function variantKey(product: Product): string {
  const size = product.size || product.variants?.find((v) => v.type === "size")?.options[0] || "";
  const color = product.color || product.variants?.find((v) => v.type === "color")?.options[0] || "";
  return `${size}|${color}`.toLowerCase();
}

/**
 * Grouping key, most reliable first:
 *  1. canonical product URL (same listing = same product),
 *  2. explicit model / GTIN / UPC / EAN,
 *  3. brand + normalized title + size/colour variant — only when a brand is
 *     known, so generic unbranded listings are not over-merged,
 *  4. otherwise the product id (no grouping).
 */
function groupKey(product: Product): string {
  const url = safeUrl(product.deeplink || product.productUrl);
  if (url) return `url:${url.split("?")[0].toLowerCase()}`;
  const model =
    product.attributes?.model ||
    product.attributes?.gtin ||
    product.attributes?.upc ||
    product.attributes?.ean;
  if (model) return `model:${String(model).toLowerCase()}`;
  const name = canonicalName(product);
  // Only merge by title when a brand is known — otherwise generic listings
  // ("smartphone", "running shoes") from different makers collapse into one.
  if (product.brand && name.length >= 8) {
    return `bn:${product.brand.toLowerCase()}:${name}::${variantKey(product)}`;
  }
  return `id:${product.id.toLowerCase()}`;
}

function toOffer(product: Product, currency: string): SellerOffer {
  return {
    merchant: product.merchant || product.ships_from || product.source || "Unknown store",
    price: product.price,
    currency,
    productUrl: safeUrl(product.deeplink || product.productUrl),
    inStock: product.stock > 0,
    deliveryInformation: product.eta
      ? `Get it in ${product.eta.replace(/^in\s+/i, "")}`
      : product.delivery_days
        ? `Delivery in ~${product.delivery_days} day${product.delivery_days === 1 ? "" : "s"}`
        : undefined,
    source: product.source ?? "unknown",
  };
}

function toNormalized(primary: Product, offers: SellerOffer[], currency: string): NormalizedProduct {
  const p = normalizeProduct(primary);
  const cheapest = offers.reduce((a, b) => (b.price < a.price ? b : a), offers[0]);
  return {
    id: p.id,
    title: p.name,
    description: p.description || undefined,
    category: p.category || undefined,
    brand: p.brand || undefined,
    price: cheapest?.price ?? p.price,
    originalPrice: p.mrp > p.price ? p.mrp : undefined,
    currency,
    merchant: cheapest?.merchant ?? p.merchant ?? p.ships_from ?? "Unknown store",
    productUrl: cheapest?.productUrl || safeUrl(p.deeplink || p.productUrl),
    imageUrl: p.image_url || undefined,
    rating: p.rating > 0 ? p.rating : undefined,
    reviewCount: p.review_count > 0 ? p.review_count : undefined,
    deliveryInformation: cheapest?.deliveryInformation,
    inStock: p.stock > 0,
    attributes: { ...(p.attributes ?? {}), ...(p.color ? { color: p.color } : {}), ...(p.size ? { size: p.size } : {}) },
    offers: offers.sort((a, b) => a.price - b.price),
    source: p.source ?? "unknown",
    lastCheckedAt: new Date().toISOString(),
  };
}

export function normalizeAndGroup(products: Product[], currency: string): NormalizedProduct[] {
  // Group identical items (same canonical URL / model / brand+title+variant) into
  // one product with several store offers — never drop the alternative store.
  const groups = new Map<string, { primary: Product; offers: SellerOffer[] }>();
  for (const product of products) {
    const key = groupKey(product);
    const existing = groups.get(key);
    const offer = toOffer(product, currency);
    if (!existing) {
      groups.set(key, { primary: product, offers: [offer] });
      continue;
    }
    // Same product from another listing → keep one (cheapest) offer per merchant so
    // "sold by N stores" stays truthful.
    const sameMerchant = existing.offers.findIndex(
      (o) => o.merchant.toLowerCase() === offer.merchant.toLowerCase()
    );
    if (sameMerchant === -1) {
      existing.offers.push(offer);
    } else if (offer.price < existing.offers[sameMerchant].price) {
      existing.offers[sameMerchant] = offer;
    }
    if (product.price < existing.primary.price) existing.primary = product;
  }

  return Array.from(groups.values()).map(({ primary, offers }) => toNormalized(primary, offers, currency));
}
