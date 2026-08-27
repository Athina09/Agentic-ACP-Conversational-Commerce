import {
  extractBrand,
  extractProductNoun,
  extractSearchQuery,
  fixShopTypos,
  looksLikeFootwear,
  queryTokens,
} from "@/lib/domain/shopping/search-query";
import {
  daysUntil,
  looksLikeDeliveryFollowUp,
  parseDeliverByDate,
  toIsoDay,
} from "@/lib/domain/shopping/delivery";
import {
  extractAudience,
  extractMerchant,
  FEATURE_KEYWORDS,
  inferCategory,
  inferOccasion,
  normalizeCategory,
} from "@/lib/domain/taxonomy";
import { getLocale } from "@/lib/domain/locale";
import { sanitizeUtterance } from "@/lib/domain/sanitize";
import { widensShopSearch } from "@/lib/domain/chat/history";

export type PriceIntent = "cap" | "around";

export interface ConstraintSet {
  searchQuery: string;
  productNoun?: string;
  audience?: "women" | "men";
  category?: string;
  brand?: string;
  maxPrice?: number;
  /** cap = under/max; around = "for 5000" / around — spend near that amount, not cheapest. */
  priceIntent?: PriceIntent;
  occasion?: string;
  useCase?: string;
  maxDeliveryDays?: number;
  deliverBy?: string;
  preferredMerchant?: string;
  compatibility?: string[];
  rawUtterance: string;
}

export function budgetCeiling(constraints: ConstraintSet): number | undefined {
  if (!constraints.maxPrice) return undefined;
  return constraints.priceIntent === "around"
    ? Math.round(constraints.maxPrice * 1.15)
    : constraints.maxPrice;
}

export function budgetFloor(constraints: ConstraintSet): number | undefined {
  if (!constraints.maxPrice || constraints.priceIntent !== "around") return undefined;
  return Math.max(1, Math.round(constraints.maxPrice * 0.45));
}

export function priceFitScore(price: number, constraints: ConstraintSet): number {
  const target = constraints.maxPrice;
  if (!target || target <= 0) return 0;
  if (constraints.priceIntent === "around") {
    const ratio = price / target;
    if (ratio < 0.35) return -40 + Math.round(ratio * 80);
    if (ratio > 1.25) return -18;
    const dist = Math.abs(price - target) / target;
    return Math.round(32 - dist * 50);
  }
  if (price <= target) return 14;
  return -Math.min(40, Math.floor((price - target) / 80));
}

function parseSpokenNumber(raw: string): number | undefined {
  const val = parseFloat(raw.replace(/,/g, ""));
  if (!Number.isFinite(val) || val <= 0) return undefined;
  return val;
}

export function parseBudget(utterance: string): { maxPrice: number; priceIntent: PriceIntent } | undefined {
  const text = utterance
    .toLowerCase()
    .replace(/rup+e*s+/g, "rupees")
    .replace(/₹/g, " rs ");

  const asRupees = (n: number, isK: boolean) => {
    const rupees = Math.round(isK ? n * 1000 : n);
    if (rupees < 50 || rupees > 10_000_000) return undefined;
    return rupees;
  };

  const kCap = text.match(
    /(?:under|below|less than|max|budget of|within)\s*(?:rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*k\b/i
  );
  if (kCap) {
    const rupees = asRupees(parseSpokenNumber(kCap[1]) ?? 0, true);
    if (rupees) return { maxPrice: rupees, priceIntent: "cap" };
  }

  const kAround = text.match(
    /(?:around|about|near|approx(?:imately)?|for|at)\s*(?:rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*k\b/i
  );
  if (kAround) {
    const rupees = asRupees(parseSpokenNumber(kAround[1]) ?? 0, true);
    if (rupees) return { maxPrice: rupees, priceIntent: "around" };
  }

  const cap = text.match(
    /(?:under|below|less than|max|budget of|within)\s*(?:rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\b/i
  );
  if (cap) {
    const rupees = asRupees(parseSpokenNumber(cap[1]) ?? 0, false);
    if (rupees) return { maxPrice: rupees, priceIntent: "cap" };
  }

  const around = text.match(
    /(?:around|about|near|approx(?:imately)?|for|at)\s*(?:rs\.?|inr)?\s*(\d[\d,]*(?:\.\d+)?)\s*(?:rs|inr|rupees)?\b/i
  );
  if (around) {
    const rupees = asRupees(parseSpokenNumber(around[1]) ?? 0, false);
    if (rupees) return { maxPrice: rupees, priceIntent: "around" };
  }

  const labeled =
    text.match(/(?:rs\.?|inr)\s*(\d[\d,]*(?:\.\d+)?)\b/i) ||
    text.match(/\b(\d[\d,]*(?:\.\d+)?)\s*(?:rs|inr|rupees)\b/i);
  if (labeled) {
    const rupees = asRupees(parseSpokenNumber(labeled[1]) ?? 0, false);
    if (rupees) return { maxPrice: rupees, priceIntent: "around" };
  }

  return undefined;
}


/**
 * ACP discover step: turn a buyer sentence into catalog search constraints.
 * Product binding happens after live search — that is what keeps recommendations on-intent.
 */
export async function parseIntent(
  utterance: string,
  previous?: ConstraintSet
): Promise<ConstraintSet> {
  const next = parseIntentHeuristic(sanitizeUtterance(utterance));
  if (!previous) {
    if (next.preferredMerchant && !next.searchQuery.trim()) {
      next.searchQuery = "groceries";
      next.category = next.category || "grocery";
    }
    return next;
  }
  return mergeFollowUp(previous, next, utterance);
}

function isFollowUp(utterance: string, next: ConstraintSet, previous: ConstraintSet): boolean {
  const text = utterance.toLowerCase();
  if (next.productNoun && next.productNoun !== previous.productNoun) {
    return false;
  }
  if (next.category && previous.category && next.category !== previous.category) {
    return false;
  }
  if (
    looksLikeFootwear(utterance) ||
    /\b(shoes?|oxfords?|footwear|milk|kurti|kurta|saree|laptop|laptops|macbook|phone|headphones)\b/.test(
      text
    )
  ) {
    return false;
  }
  if (
    /\b(cheaper|sasta|lower|another|more|instead|cod|first|same|again|that one|this one|those|the other|compare|pros|cons|suits me|suit me|better|faster|fastest|delivery|deliver|arrive)\b/.test(
      text
    )
  ) {
    return !/\b(party|parties|wedding|sangeet|interview|diwali|shaadi)\b/.test(text);
  }
  if (
    looksLikeDeliveryFollowUp(utterance) ||
    /\b(delivery|deliver|arrive)\b/.test(text)
  ) {
    return true;
  }
  if (next.brand && previous.brand && next.brand !== previous.brand) {
    return false;
  }
  return !next.productNoun || utterance.trim().split(/\s+/).length <= 5;
}

export function mergeFollowUp(
  previous: ConstraintSet,
  next: ConstraintSet,
  utterance: string
): ConstraintSet {
  if (!isFollowUp(utterance, next, previous)) return next;

  const text = utterance.toLowerCase();
  let maxPrice = next.maxPrice ?? previous.maxPrice;
  let priceIntent = next.maxPrice ? next.priceIntent : previous.priceIntent;
  if (/\b(cheaper|sasta|lower)\b/.test(text)) {
    const base = previous.maxPrice ?? next.maxPrice ?? 800;
    maxPrice = Math.max(99, Math.round(base * 0.7));
    priceIntent = "cap";
  }

  const productNoun = next.productNoun ?? previous.productNoun;
  const audience = next.audience ?? previous.audience;
  const brand = widensShopSearch(utterance) ? undefined : (next.brand ?? previous.brand);
  const seen = new Set(queryTokens(previous.searchQuery));
  if (productNoun) seen.add(productNoun);
  if (audience) seen.add(audience);
  if (brand) seen.add(brand);
  const FOLLOW_NOISE = new Set([
    "faster",
    "fastest",
    "amazon",
    "flipkart",
    "myntra",
    "nykaa",
    "zepto",
    "blinkit",
    "need",
    "delivery",
    "deliver",
    "august",
    "aug",
    "january",
    "february",
    "march",
    "april",
    "june",
    "july",
    "september",
    "october",
    "november",
    "december",
  ]);
  const extraTokens = queryTokens(next.searchQuery).filter(
    (token) => !seen.has(token) && !FOLLOW_NOISE.has(token) && !/^\d+$/.test(token)
  );
  const searchQuery = widensShopSearch(utterance)
    ? productNoun || previous.searchQuery
    : extraTokens.length
      ? `${previous.searchQuery} ${extraTokens.join(" ")}`.trim()
      : previous.searchQuery;

  return {
    ...previous,
    audience,
    brand,
    productNoun,
    category: next.category ?? previous.category,
    occasion: next.occasion ?? previous.occasion,
    maxPrice,
    priceIntent,
    maxDeliveryDays: next.maxDeliveryDays ?? previous.maxDeliveryDays,
    deliverBy: next.deliverBy ?? previous.deliverBy,
    preferredMerchant: next.preferredMerchant ?? previous.preferredMerchant,
    compatibility: next.compatibility ?? previous.compatibility,
    rawUtterance: `${previous.rawUtterance}; ${utterance}`,
    searchQuery,
  };
}

export function parseIntentHeuristic(utterance: string): ConstraintSet {
  utterance = fixShopTypos(sanitizeUtterance(utterance));
  const text = utterance.toLowerCase();
  const constraints: ConstraintSet = {
    rawUtterance: utterance,
    searchQuery: extractSearchQuery(utterance),
  };

  const budget = parseBudget(utterance);
  if (budget) {
    constraints.maxPrice = budget.maxPrice;
    constraints.priceIntent = budget.priceIntent;
  }

  constraints.category = inferCategory(text);
  constraints.brand = extractBrand(text);
  constraints.audience = extractAudience(text);
  constraints.productNoun = extractProductNoun(constraints.searchQuery);
  constraints.preferredMerchant = extractMerchant(text);
  if (!constraints.audience && (constraints.productNoun === "saree" || constraints.productNoun === "kurta" || /\bkurtis?\b/.test(text))) {
    constraints.audience = "women";
  }
  if (looksLikeFootwear(utterance)) {
    constraints.category = "footwear";
    constraints.productNoun = "shoes";
    if (!/\bshoes?\b/i.test(constraints.searchQuery)) {
      constraints.searchQuery = `shoes ${constraints.searchQuery}`.trim();
    }
  }

  const spokenNoun = /\bkurtis?\b/.test(text)
    ? text.includes("kurti")
      ? "kurti"
      : "kurta"
    : constraints.productNoun;
  const extras = queryTokens(constraints.searchQuery).filter((token) => {
    if (token === constraints.brand) return false;
    if (token === constraints.audience) return false;
    if (token === spokenNoun || token === constraints.productNoun) return false;
    if (token === "kurti" || token === "kurta" || token === "kurtis") return false;
    return true;
  });
  const rebuilt = [constraints.audience, constraints.brand, ...extras, spokenNoun]
    .filter((part): part is string => Boolean(part))
    .join(" ");
  if (rebuilt && spokenNoun) constraints.searchQuery = rebuilt;

  constraints.occasion = inferOccasion(text);

  if (constraints.occasion && constraints.category) {
    constraints.useCase = `${constraints.occasion} ${constraints.category}`;
  } else if (constraints.occasion) {
    constraints.useCase = `${constraints.occasion} use`;
  }

  const delivery = getLocale().deliveryTerms;
  if (delivery.today.test(text) || /\b(?:in|within)\s*(?:a|1|one)\s*days?\b/.test(text)) {
    constraints.maxDeliveryDays = 1;
  } else if (delivery.tomorrow.test(text)) {
    constraints.maxDeliveryDays = 1;
  } else if (delivery.urgent.test(text) || /(immediately|soon)/i.test(text)) {
    const daysMatch = text.match(/(?:within|in|under)\s*(\d+)\s*day/i);
    constraints.maxDeliveryDays = daysMatch ? parseInt(daysMatch[1], 10) : 1;
  }

  const deliverBy = parseDeliverByDate(utterance);
  if (deliverBy) {
    constraints.deliverBy = toIsoDay(deliverBy);
    const days = daysUntil(deliverBy);
    constraints.maxDeliveryDays = days < 1 ? 1 : days;
  }

  const compatibilities: string[] = [];
  for (const kw of FEATURE_KEYWORDS) {
    if (text.includes(kw)) {
      compatibilities.push(kw.replace(/\s+/g, "-"));
    }
  }
  if (compatibilities.length > 0) {
    constraints.compatibility = Array.from(new Set(compatibilities));
  }

  return constraints;
}

export function mergeIntent(heuristic: ConstraintSet, llm: ConstraintSet): ConstraintSet {
  const searchQuery = llm.searchQuery || heuristic.searchQuery;
  return {
    rawUtterance: heuristic.rawUtterance,
    searchQuery,
    productNoun: extractProductNoun(searchQuery) || heuristic.productNoun || llm.productNoun,
    category: normalizeCategory(heuristic.category ?? llm.category),
    brand: heuristic.brand || llm.brand,
    maxPrice: heuristic.maxPrice ?? llm.maxPrice,
    priceIntent: heuristic.priceIntent ?? llm.priceIntent,
    occasion: heuristic.occasion ?? llm.occasion,
    useCase: llm.useCase || heuristic.useCase,
    maxDeliveryDays: heuristic.maxDeliveryDays ?? llm.maxDeliveryDays,
    deliverBy: heuristic.deliverBy ?? llm.deliverBy,
    preferredMerchant: heuristic.preferredMerchant ?? llm.preferredMerchant,
    compatibility: heuristic.compatibility ?? llm.compatibility,
  };
}
