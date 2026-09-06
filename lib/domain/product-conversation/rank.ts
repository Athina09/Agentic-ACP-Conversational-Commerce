/**
 * Preference-aware filtering + ranking for conversational search results.
 *
 * Hard filters remove products that can't satisfy a stated compatibility
 * requirement (size, storage, dimensions, budget ceiling, out of stock).
 * Surviving products are scored on a weighted blend:
 *
 *   30% preference match · 20% merchant trust · 15% rating quality
 *   15% price / value     · 10% review confidence · 5% delivery · 5% freshness
 *
 * Rating is always weighed together with review count so 5★ (2 reviews) does not
 * beat 4.6★ (5,000 reviews).
 */

import type { BudgetValue, ProductSearchSession } from "@/lib/domain/product-conversation/types";
import type {
  NormalizedProduct,
  RankedProduct,
  RankingLabel,
} from "@/lib/domain/product-conversation/types";
import { isTopPlatform } from "@/lib/merchants/top-platforms";
import { isTryOnEligible } from "@/lib/domain/product-conversation/tryon";

const WEIGHTS = {
  preference: 0.3,
  merchantTrust: 0.2,
  rating: 0.15,
  priceValue: 0.15,
  reviewConfidence: 0.1,
  delivery: 0.05,
  freshness: 0.05,
} as const;

const HIGH_TRUST = new Set([
  "amazon",
  "flipkart",
  "myntra",
  "nykaa",
  "croma",
  "reliance digital",
  "tata cliq",
  "ajio",
  "vijay sales",
  "pepperfry",
  "urban ladder",
  "ikea",
  "bigbasket",
  "blinkit",
  "zepto",
]);

function text(value: unknown): string {
  return typeof value === "string" ? value.toLowerCase() : "";
}

function budget(session: ProductSearchSession): BudgetValue | undefined {
  return session.attributes.budget as BudgetValue | undefined;
}

/** Numbers pulled from a free-text size/storage/dimension value, for matching. */
function digits(value: string): string[] {
  return (value.match(/\d+(?:\.\d+)?/g) ?? []).map(String);
}

export type FilterResult = {
  kept: NormalizedProduct[];
  removed: { product: NormalizedProduct; reason: string }[];
};

export function applyHardFilters(
  products: NormalizedProduct[],
  session: ProductSearchSession
): FilterResult {
  const b = budget(session);
  const ceiling = b && b.max > 0 && b.max < Number.MAX_SAFE_INTEGER ? b.max : undefined;
  // A lower bound only bites as a hard filter inside a real *band* (min AND max).
  // "Above ₹60,000" on its own is an aspiration, not a reason to hide a great
  // ₹58,000 phone — the ranker's price/value score handles it instead.
  const floor = b && b.min > 0 && ceiling !== undefined ? b.min : undefined;
  const wantSize = text(session.attributes.size);
  const wantStorage = text(session.attributes.storage);
  const wantDimensions = text(session.attributes.dimensions);

  const kept: NormalizedProduct[] = [];
  const belowBand: NormalizedProduct[] = [];
  const removed: { product: NormalizedProduct; reason: string }[] = [];

  for (const product of products) {
    if (product.inStock === false) {
      removed.push({ product, reason: "out of stock" });
      continue;
    }
    // Hard filter on the *ceiling* (spec: "Maximum budget").
    if (ceiling && product.price > ceiling * 1.05) {
      removed.push({ product, reason: `over budget (${product.currency} ${Math.round(product.price)})` });
      continue;
    }
    const hay = `${product.title} ${JSON.stringify(product.attributes)}`.toLowerCase();
    if (wantSize && digits(wantSize).length) {
      const sizeNums = digits(wantSize);
      const mentionsSize = /\b(size|uk|us|eu)\b/.test(hay) || sizeNums.some((n) => hay.includes(n));
      // Only hard-drop when the listing clearly states a *different* size.
      const statesOtherSize =
        /\b(uk|us|eu|size)\s?\d+/.test(hay) && !sizeNums.some((n) => hay.includes(n));
      if (statesOtherSize && !mentionsSize) {
        removed.push({ product, reason: `size ${wantSize} not available` });
        continue;
      }
    }
    if (wantStorage && digits(wantStorage).length) {
      const storageNum = digits(wantStorage)[0];
      const statesOtherStorage =
        /\d+\s?(gb|tb)\b/.test(hay) && !hay.includes(`${storageNum}gb`) && !hay.includes(`${storageNum} gb`) && !hay.includes(`${storageNum}tb`);
      if (statesOtherStorage) {
        removed.push({ product, reason: `${wantStorage} storage not matched` });
        continue;
      }
    }
    if (wantDimensions && /\bfits|small|compact\b/.test(wantDimensions)) {
      // soft — never hard-drop on fuzzy dimensions
    }
    // Budget *band* lower bound. Three tiers:
    //  - >= floor           : in band, always kept
    //  - floor*0.5 .. floor : "near your range", kept only to backfill a thin page
    //  - < floor*0.5        : clearly not what they asked — always removed
    if (floor && product.price < floor) {
      if (product.price < floor * 0.5) {
        removed.push({ product, reason: `below the ₹${floor} budget floor (₹${Math.round(product.price)})` });
      } else {
        belowBand.push(product);
      }
      continue;
    }
    kept.push(product);
  }

  if (belowBand.length > 0) {
    belowBand.sort((a, b2) => b2.price - a.price); // closest-to-band first
    // Only borrow near-band items when the in-band page is genuinely thin.
    const backfill = kept.length >= 4 ? 0 : Math.max(0, 6 - kept.length);
    kept.push(...belowBand.slice(0, backfill));
    for (const product of belowBand.slice(backfill)) {
      removed.push({ product, reason: "below the stated budget band" });
    }
  }

  return { kept, removed };
}

function preferenceScore(product: NormalizedProduct, session: ProductSearchSession): number {
  const entries = Object.entries(session.attributes).filter(([k]) => k !== "budget");
  if (entries.length === 0) return 0.6;
  const hay = `${product.title} ${product.brand ?? ""} ${product.description ?? ""} ${JSON.stringify(
    product.attributes
  )}`.toLowerCase();
  let hits = 0;
  let considered = 0;
  for (const [, value] of entries) {
    const v = text(value);
    if (!v) continue;
    considered += 1;
    const tokens = v.split(/[\s/]+/).filter((t) => t.length >= 3);
    if (tokens.length === 0) {
      hits += 0.5;
      continue;
    }
    const matched = tokens.filter((t) => hay.includes(t)).length;
    hits += matched / tokens.length;
  }
  if (considered === 0) return 0.6;
  return Math.min(1, hits / considered);
}

function merchantTrustScore(product: NormalizedProduct): number {
  const names = [product.merchant, ...product.offers.map((o) => o.merchant)].map((n) => n.toLowerCase());
  if (names.some((n) => HIGH_TRUST.has(n))) return 1;
  if (names.some((n) => isTopPlatform(n))) return 0.85;
  if (product.offers.length > 1) return 0.6;
  if (product.source === "websearch") return 0.4;
  return 0.5;
}

function ratingScore(product: NormalizedProduct): number {
  if (!product.rating) return 0.4;
  return Math.max(0, Math.min(1, (product.rating - 3) / 2));
}

function reviewConfidenceScore(product: NormalizedProduct): number {
  const n = product.reviewCount ?? 0;
  if (n <= 0) return 0.2;
  // log-scaled: ~50 reviews -> .5, ~1000 -> .8, 10k+ -> ~1
  return Math.max(0, Math.min(1, Math.log10(n + 1) / 4));
}

function priceValueScore(product: NormalizedProduct, session: ProductSearchSession): number {
  const b = budget(session);
  let score = 0.5;
  if (product.originalPrice && product.originalPrice > product.price) {
    const off = (product.originalPrice - product.price) / product.originalPrice;
    score += Math.min(0.3, off);
  }
  if (b && b.max > 0 && b.max < Number.MAX_SAFE_INTEGER) {
    const ratio = product.price / b.max;
    if (ratio <= 1) score += 0.2 * (1 - Math.abs(0.75 - ratio));
    else score -= 0.3;
  } else if (b && b.min > 0) {
    // Min-only ("above ₹X"): softly prefer items at or above the floor without
    // hiding cheaper ones.
    score += product.price >= b.min ? 0.15 : -0.1;
  }
  if (product.offers.length > 1) score += 0.05;
  return Math.max(0, Math.min(1, score));
}

function deliveryScore(product: NormalizedProduct): number {
  const info = (product.deliveryInformation ?? "").toLowerCase();
  if (/today|tonight|\b(\d+)\s?(min|hour)/.test(info)) return 1;
  if (/tomorrow|1 day|next day/.test(info)) return 0.9;
  if (/2 day|3 day|~2|~3/.test(info)) return 0.7;
  if (info) return 0.55;
  return 0.4;
}

function freshnessScore(product: NormalizedProduct): number {
  const age = Date.now() - new Date(product.lastCheckedAt).getTime();
  if (Number.isNaN(age)) return 0.5;
  const hours = age / 3_600_000;
  if (hours < 1) return 1;
  if (hours < 6) return 0.8;
  if (hours < 24) return 0.6;
  return 0.4;
}

function explanationFor(
  product: NormalizedProduct,
  breakdown: RankedProduct["breakdown"],
  session: ProductSearchSession,
  labels: RankingLabel[]
): string {
  const bits: string[] = [];
  if (labels.includes("Closest preference match") || breakdown.preference >= 0.75) {
    const matched = Object.entries(session.attributes)
      .filter(([k]) => k !== "budget")
      .map(([, v]) => (typeof v === "string" ? v : ""))
      .filter((v) => v && product.title.toLowerCase().includes(v.toLowerCase()));
    if (matched.length) bits.push(`matches ${matched.slice(0, 3).join(", ")}`);
  }
  if (product.rating && (product.reviewCount ?? 0) >= 20) {
    bits.push(`${product.rating.toFixed(1)}★ from ${Intl.NumberFormat("en-IN").format(product.reviewCount ?? 0)} reviews`);
  }
  const b = budget(session);
  if (b && b.max > 0 && b.max < Number.MAX_SAFE_INTEGER && product.price <= b.max) {
    bits.push(
      `is within budget at ${product.currency} ${Intl.NumberFormat("en-IN").format(Math.round(product.price))}`
    );
  }
  if (product.offers.length > 1) bits.push(`${product.offers.length} stores carry it`);
  if (breakdown.delivery >= 0.9) bits.push("fast delivery");
  if (bits.length === 0) bits.push(`available on ${product.merchant}`);
  return `Recommended because it ${bits.join("; ")}.`;
}

/**
 * Soft round-robin so one merchant does not fill the whole shortlist when the
 * live feed is skewed. Keeps the top pick in place; below it, no merchant gets a
 * third slot until every other merchant has had a second.
 */
function diversifyByMerchant(rows: RankedProduct[]): RankedProduct[] {
  if (rows.length <= 3) return [...rows];
  const byMerchant = new Map<string, RankedProduct[]>();
  for (const row of rows) {
    const key = row.product.merchant.toLowerCase();
    (byMerchant.get(key) ?? byMerchant.set(key, []).get(key)!).push(row);
  }
  if (byMerchant.size <= 1) return [...rows];
  const queues = Array.from(byMerchant.values());
  const out: RankedProduct[] = [];
  while (out.length < rows.length) {
    let progressed = false;
    for (const queue of queues) {
      const next = queue.shift();
      if (next) {
        out.push(next);
        progressed = true;
      }
    }
    if (!progressed) break;
  }
  // Preserve the original #1.
  if (out[0] !== rows[0]) {
    const idx = out.indexOf(rows[0]);
    if (idx > 0) {
      out.splice(idx, 1);
      out.unshift(rows[0]);
    }
  }
  return out;
}

export function rankProducts(
  products: NormalizedProduct[],
  session: ProductSearchSession
): RankedProduct[] {
  const scored = products.map((product) => {
    const breakdown = {
      preference: preferenceScore(product, session),
      merchantTrust: merchantTrustScore(product),
      rating: ratingScore(product),
      priceValue: priceValueScore(product, session),
      reviewConfidence: reviewConfidenceScore(product),
      delivery: deliveryScore(product),
      freshness: freshnessScore(product),
    };
    const score =
      breakdown.preference * WEIGHTS.preference +
      breakdown.merchantTrust * WEIGHTS.merchantTrust +
      breakdown.rating * WEIGHTS.rating +
      breakdown.priceValue * WEIGHTS.priceValue +
      breakdown.reviewConfidence * WEIGHTS.reviewConfidence +
      breakdown.delivery * WEIGHTS.delivery +
      breakdown.freshness * WEIGHTS.freshness;
    return { product, score, breakdown, labels: [] as RankingLabel[], explanation: "", tryOnEligible: false };
  });

  scored.sort((a, b) => b.score - a.score);
  const topByScore = scored[0];
  const result = diversifyByMerchant(scored);

  if (result.length > 0) {
    (topByScore ?? result[0]).labels.push("Best overall");
    const byPrice = [...scored].sort((a, b) => a.product.price - b.product.price);
    byPrice[0].labels.push("Lowest price");
    const byValue = [...scored].sort((a, b) => b.breakdown.priceValue - a.breakdown.priceValue);
    if (!byValue[0].labels.includes("Best overall")) byValue[0].labels.push("Best value");
    const rated = scored.filter((s) => (s.product.reviewCount ?? 0) >= 20 && s.product.rating);
    const byRating = (rated.length ? rated : scored).sort(
      (a, b) => b.breakdown.rating + b.breakdown.reviewConfidence - (a.breakdown.rating + a.breakdown.reviewConfidence)
    );
    if (byRating[0] && !byRating[0].labels.includes("Best overall")) byRating[0].labels.push("Best rated");
    const byDelivery = [...scored].sort((a, b) => b.breakdown.delivery - a.breakdown.delivery);
    if (byDelivery[0].breakdown.delivery >= 0.9 && !byDelivery[0].labels.includes("Best overall")) {
      byDelivery[0].labels.push("Fastest delivery");
    }
    const byPref = [...scored].sort((a, b) => b.breakdown.preference - a.breakdown.preference);
    if (byPref[0].breakdown.preference >= 0.6 && !byPref[0].labels.includes("Best overall")) {
      byPref[0].labels.push("Closest preference match");
    }
  }

  for (const s of result) {
    s.tryOnEligible = isTryOnEligible(s.product, session.category);
    s.explanation = explanationFor(s.product, s.breakdown, session, s.labels);
  }
  return result;
}

/** When nothing survives, propose relaxing one filter at a time (most restrictive first). */
export function relaxationSuggestions(session: ProductSearchSession, removed: FilterResult["removed"]): string[] {
  const out: string[] = [];
  const b = budget(session);
  const overBudget = removed.filter((r) => r.reason.startsWith("over budget")).length;
  if (b && b.max > 0 && b.max < Number.MAX_SAFE_INTEGER && overBudget > 0) {
    const bumped = Math.round((b.max * 1.25) / 100) * 100;
    out.push(`Raise the budget from ${b.currency} ${b.max} to about ${b.currency} ${bumped}.`);
  }
  const belowFloor = removed.filter((r) => r.reason.includes("budget floor") || r.reason.includes("below the stated")).length;
  if (b && b.min > 0 && belowFloor > 0) {
    out.push(`Lower the minimum from ${b.currency} ${b.min} — most matches sit below it.`);
  }
  if (removed.some((r) => r.reason.includes("size"))) {
    out.push(`Allow nearby sizes instead of exactly ${text(session.attributes.size) || "your size"}.`);
  }
  if (removed.some((r) => r.reason.includes("storage"))) {
    out.push("Consider a nearby storage tier.");
  }
  if (session.attributes.colour) {
    out.push(`Drop the colour filter (${text(session.attributes.colour)}).`);
  }
  if (session.attributes.preferredBrand || session.attributes.brand) {
    out.push("Open up to other brands.");
  }
  if (out.length === 0) {
    out.push("Try a broader product type or remove one preference.");
  }
  return out.slice(0, 4);
}
