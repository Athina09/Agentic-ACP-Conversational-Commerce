/**
 * Virtual try-on eligibility for a normalized product. Thin wrapper over the
 * existing try-on category classifier so the conversational results surface uses
 * exactly the same rule as the rest of the app.
 */

import { isTryOnSupportedCategory } from "@/lib/tryon/classify-category";
import type { FittingProduct } from "@/lib/fitting-room/products";
import type { NormalizedProduct } from "@/lib/domain/product-conversation/types";

/** Categories the interview considers "fashion" for try-on purposes. */
const FASHION_CATEGORIES = new Set(["saree", "dress"]);

export function isTryOnEligible(
  product: NormalizedProduct,
  interviewCategory: string | null
): boolean {
  if (interviewCategory && FASHION_CATEGORIES.has(interviewCategory)) return true;
  return isTryOnSupportedCategory(product.category ?? "", product.title);
}

function formatMoney(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${Math.round(amount)}`;
  }
}

/** Shape a normalized product for the existing Fitting Room rack (client-side pin). */
export function normalizedToFittingProduct(product: NormalizedProduct): FittingProduct {
  return {
    id: product.id,
    name: product.title,
    price: formatMoney(product.price, product.currency),
    priceValue: product.price,
    category: product.category ?? "",
    image: product.imageUrl ?? "",
    merchant: product.merchant,
    deeplink: product.productUrl || undefined,
  };
}
