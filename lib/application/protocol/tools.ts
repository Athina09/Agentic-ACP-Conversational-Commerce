import { getUcpManifest, hasCapability } from "@/lib/application/protocol/manifest";
import { getDiscounts } from "@/lib/application/protocol/discounts";
import { searchProducts } from "@/lib/application/shopping/discovery/search-products";
import {
  cancelCheckout,
  completeCheckout,
  createCheckout,
  getCheckout,
  updateCheckout,
} from "@/lib/application/checkout/sessions";
import type {
  RazorpayPaymentProof,
  UcpBuyer,
  UcpLineItemInput,
  UcpShipping,
} from "@/lib/domain/checkout/types";

const ORIGIN = process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000";

export async function get_ucp_manifest(origin = ORIGIN) {
  return getUcpManifest(origin);
}

export async function search_products(
  query: string,
  filters?: { categories?: string[]; price?: { min?: number; max?: number }; requestedCount?: number }
) {
  const manifest = getUcpManifest(ORIGIN);
  if (!hasCapability(manifest, "dev.ucp.shopping.catalog.search")) {
    throw new Error("This merchant has not published catalog search.");
  }
  const requestedCount = filters?.requestedCount ?? 8;
  const result = await searchProducts({
    query,
    requestedCount,
    filters: {
      category: filters?.categories?.[0],
      minPrice: filters?.price?.min,
      maxPrice: filters?.price?.max,
      requestedCount,
    },
    constraints: {
      rawUtterance: query,
      searchQuery: query,
      category: filters?.categories?.[0],
      maxPrice: filters?.price?.max,
      minPrice: filters?.price?.min,
      requestedCount,
    },
  });
  return {
    products: result.products.slice(0, Math.min(requestedCount, 12)),
    meta: result.meta,
  };
}

export async function create_checkout_session(line_items: UcpLineItemInput[], buyer?: UcpBuyer) {
  const manifest = getUcpManifest(ORIGIN);
  if (!hasCapability(manifest, "dev.ucp.shopping.checkout")) {
    throw new Error("This merchant has not published checkout.");
  }
  return createCheckout(line_items, buyer, ORIGIN);
}

export async function update_checkout_session(
  session_id: string,
  input: { buyer?: UcpBuyer; shipping?: UcpShipping; line_items?: UcpLineItemInput[] }
) {
  return updateCheckout(session_id, input.line_items, input.buyer, ORIGIN, input.shipping);
}

export async function complete_checkout_session(
  session_id: string,
  payment_token?: RazorpayPaymentProof
) {
  return completeCheckout(session_id, payment_token);
}

export async function cancel_checkout_session(session_id: string) {
  return cancelCheckout(session_id);
}

export function get_discounts(product_id?: string, category?: string) {
  const manifest = getUcpManifest(ORIGIN);
  if (!hasCapability(manifest, "dev.ucp.shopping.discounts")) {
    return [];
  }
  return getDiscounts({ productId: product_id, category });
}

export { getCheckout };
