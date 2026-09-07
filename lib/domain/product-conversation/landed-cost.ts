/**
 * Landed-cost estimator for the guided-search "budget intelligence".
 *
 *   landed total = base price + tax + shipping − discount
 *
 * A TypeScript port of the Python service's `shopping-assistant/landed_cost.py`,
 * kept deliberately in step with it (same component keys, same fallbacks). If a
 * provider already reported a tax / shipping / discount amount on the product's
 * `attributes`, that value wins; otherwise we fall back to the flat estimates
 * below.
 *
 * Estimates are just that — they exist so a budget cap can mean "all-in", and so
 * the shopper can see roughly what they'll actually pay, not a bare list price.
 */

import type { NormalizedProduct } from "@/lib/domain/product-conversation/types";

export type LandedCostConfig = {
  /** Flat tax rate applied to the base price when the provider gives none. */
  taxPercent: number;
  /** `[maxSubtotal, fee]` tiers, ascending; the first tier the base fits under wins. */
  shippingTiers: [number, number][];
  /** Fee when the base price is above every tier. */
  shippingFallback: number;
};

/** Mirrors `config.py` defaults: 18% GST, shipping 0 / ₹49 / ₹99 / ₹149. */
export const DEFAULT_LANDED_COST: LandedCostConfig = {
  taxPercent: 18,
  shippingTiers: [
    [500, 0],
    [2000, 49],
    [10000, 99],
  ],
  shippingFallback: 149,
};

export type LandedCostBreakdown = {
  base: number;
  tax: number;
  shipping: number;
  discount: number;
  total: number;
  /** True when tax / shipping were estimated rather than provider-supplied. */
  estimated: boolean;
};

const TAX_KEYS = ["estimated_tax", "tax_amount", "tax", "gst", "gst_amount", "vat"];
const TAX_RATE_KEYS = ["tax_percent", "tax_rate", "gst_percent", "gst_rate"];
const SHIPPING_KEYS = [
  "estimated_shipping",
  "shipping_fee",
  "shipping_cost",
  "shipping",
  "delivery_fee",
  "delivery_charge",
];
const DISCOUNT_KEYS = [
  "applicable_discount",
  "discount_amount",
  "discount",
  "coupon_discount",
  "instant_discount",
];

function toNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  if (typeof value === "boolean") return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") {
    const n = Number(value.replace(/[,₹]/g, "").replace(/INR/gi, "").trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** First numeric value for any of `keys` in the product's attribute bag. */
function provided(attrs: Record<string, unknown>, keys: string[]): number | null {
  const lower: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(attrs)) lower[k.toLowerCase()] = v;
  for (const key of keys) {
    const n = toNumber(lower[key]);
    if (n != null) return n;
  }
  return null;
}

function estimateShipping(base: number, cfg: LandedCostConfig): number {
  for (const [cutoff, fee] of cfg.shippingTiers) {
    if (base <= cutoff) return fee;
  }
  return cfg.shippingFallback;
}

/** All-in cost of one unit, with its component breakdown. */
export function landedCost(
  product: Pick<NormalizedProduct, "price" | "attributes">,
  cfg: LandedCostConfig = DEFAULT_LANDED_COST
): LandedCostBreakdown {
  const base = Math.max(0, toNumber(product.price) ?? 0);
  const attrs = product.attributes ?? {};
  if (base <= 0) {
    return { base: 0, tax: 0, shipping: 0, discount: 0, total: 0, estimated: false };
  }

  let estimated = false;

  let tax = provided(attrs, TAX_KEYS);
  if (tax == null) {
    const rate = provided(attrs, TAX_RATE_KEYS);
    tax = rate != null ? (base * rate) / 100 : (base * cfg.taxPercent) / 100;
    estimated = true;
  }

  let shipping = provided(attrs, SHIPPING_KEYS);
  if (shipping == null) {
    shipping = estimateShipping(base, cfg);
    estimated = true;
  }

  const discount = provided(attrs, DISCOUNT_KEYS) ?? 0;

  const total = Math.max(0, base + tax + shipping - discount);
  return {
    base: Math.round(base),
    tax: Math.round(tax),
    shipping: Math.round(shipping),
    discount: Math.round(discount),
    total: Math.round(total),
    estimated,
  };
}

/** Just the all-in number — for filtering / ranking where the breakdown isn't needed. */
export function landedTotal(
  product: Pick<NormalizedProduct, "price" | "attributes">,
  cfg: LandedCostConfig = DEFAULT_LANDED_COST
): number {
  return landedCost(product, cfg).total;
}
