import {
  extractBrand,
  extractProductNoun,
  extractSearchQuery,
  fixShopTypos,
  looksLikeFootwear,
  looksLikePhoneAsk,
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
  extractBrandOwnSiteRequest,
  extractMerchant,
  extractNamedStore,
  FEATURE_KEYWORDS,
  inferCategory,
  inferOccasion,
  normalizeCategory,
} from "@/lib/domain/taxonomy";
import { getLocale } from "@/lib/domain/locale";
import { sanitizeUtterance } from "@/lib/domain/sanitize";
import { widensShopSearch, isShopFollowUp } from "@/lib/domain/chat/history";
import {
  inferLanguageHint,
  inferShopPersona,
  inferSortBy,
  parseColors,
  parseExcludedBrands,
  parseRequestedCount,
  parseSizes,
  parseStyles,
} from "@/lib/domain/shopping/intent-extras";
import { detectNeedsLLM } from "@/lib/agent/language-detect";
import { parseIntentWithGemini } from "@/lib/agent/multilingual-intent";

export type PriceIntent = "cap" | "around";

export type ShopSortBy = "relevance" | "price_low" | "price_high" | "rating" | "best";

export type ShopPersona = "college" | "work" | "casual" | "gifting" | "budget" | "premium";

export interface ConstraintSet {
  searchQuery: string;
  productNoun?: string;
  audience?: "women" | "men";
  category?: string;
  brand?: string;
  brands?: string[];
  excludedBrands?: string[];
  maxPrice?: number;
  minPrice?: number;
  /** cap = under/max; around = "for 5000" / around — spend near that amount, not cheapest. */
  priceIntent?: PriceIntent;
  occasion?: string;
  useCase?: string;
  maxDeliveryDays?: number;
  deliverBy?: string;
  preferredMerchant?: string;
  clarifyingAsked?: boolean;
  compatibility?: string[];
  requestedCount?: number;
  colors?: string[];
  sizes?: string[];
  styles?: string[];
  sortBy?: ShopSortBy;
  language?: string;
  persona?: ShopPersona;
  similarTo?: { id?: string; name?: string; price?: number };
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
    .replace(/₹/g, " rs ")
    .replace(/\bkulla\b/g, " under ")
    .replace(/\bke\s+andar\b/g, " under ")
    .replace(/\bke\s+niche\b/g, " under ");

  const asRupees = (n: number, isK: boolean) => {
    const rupees = Math.round(isK ? n * 1000 : n);
    if (rupees < 50 || rupees > 10_000_000) return undefined;
    return rupees;
  };

  const trailingK = text.match(/(\d+(?:\.\d+)?)\s*k\b/i);
  if (trailingK && /(?:under|below|less|max|budget|within|tak)/i.test(text)) {
    const rupees = asRupees(parseSpokenNumber(trailingK[1]) ?? 0, true);
    if (rupees) return { maxPrice: rupees, priceIntent: "cap" };
  }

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
  // Cost-conscious routing: Only call Gemini for Indic scripts & Hinglish/Tanglish code-mixed messages.
  // Clean English queries continue to use the instant, free rule-based parser below.
  if (detectNeedsLLM(utterance)) {
    return parseIntentWithGemini(utterance, previous);
  }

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
    (looksLikeFootwear(utterance) && previous.productNoun !== "shoes" && previous.productNoun !== "shoe") ||
    (looksLikePhoneAsk(utterance) && previous.productNoun !== "phone") ||
    (/\b(milk)\b/.test(text) && previous.productNoun !== "milk") ||
    (/\b(kurti|kurta)\b/.test(text) && previous.productNoun !== "kurta") ||
    (/\b(saree|sari)\b/.test(text) && previous.productNoun !== "saree") ||
    (/\b(laptop|macbook)\b/.test(text) && previous.productNoun !== "laptop")
  ) {
    return false;
  }

  if (isShopFollowUp(utterance) || widensShopSearch(utterance)) {
    return true;
  }

  const previousTokens = new Set(queryTokens(previous.searchQuery));
  const novelTokens = queryTokens(next.searchQuery).filter(
    (token) => !previousTokens.has(token) && token.length >= 3 && !/^\d+$/.test(token)
  );
  if (novelTokens.length >= 2) {
    return false;
  }

  if (
    /\b(cheaper|sasta|lower|another|more|instead|cod|first|same|again|that one|this one|those|the other|compare|pros|cons|suits me|suit me|better|faster|fastest|delivery|deliver|arrive|only|not |top \d+|give me \d+|nearby style|recommend again)\b/.test(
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
  if (next.colors?.length || next.requestedCount || next.maxPrice) {
    return !next.productNoun || utterance.trim().split(/\s+/).length <= 6;
  }
  return false;
}

export function mergeFollowUp(
  previous: ConstraintSet,
  next: ConstraintSet,
  utterance: string
): ConstraintSet {
  if (!isFollowUp(utterance, next, previous)) return next;

  const text = utterance.toLowerCase();
  const productNoun = next.productNoun ?? previous.productNoun;
  const audience = next.audience ?? previous.audience;
  const isWiden = widensShopSearch(utterance);
  const brand = isWiden ? undefined : (next.brand ?? previous.brand);
  let sortBy = next.sortBy ?? previous.sortBy;
  let maxPrice = next.maxPrice ?? previous.maxPrice;
  let priceIntent = next.maxPrice ? next.priceIntent : previous.priceIntent;
  if (/\b(cheaper|sasta|lower)\b/.test(text)) {
    if (previous.maxPrice || next.maxPrice) {
      const base = (previous.maxPrice ?? next.maxPrice)!;
      maxPrice = Math.max(99, Math.round(base * 0.7));
      priceIntent = "cap";
    } else {
      sortBy = "price_low";
    }
  }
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
  const searchQuery = isWiden
    ? productNoun || previous.searchQuery
    : extraTokens.length
      ? `${previous.searchQuery} ${extraTokens.join(" ")}`.trim()
      : previous.searchQuery;

  return {
    ...previous,
    audience,
    brand,
    brands: uniqueStrings([...(next.brands ?? []), ...(isWiden ? [] : (previous.brands ?? [])), brand].filter(Boolean) as string[]),
    excludedBrands: uniqueStrings([
      ...(previous.excludedBrands ?? []),
      ...(next.excludedBrands ?? []),
    ]),
    productNoun,
    category: next.category ?? previous.category,
    occasion: next.occasion ?? previous.occasion,
    maxPrice,
    minPrice: next.minPrice ?? previous.minPrice,
    priceIntent,
    maxDeliveryDays: next.maxDeliveryDays ?? previous.maxDeliveryDays,
    deliverBy: next.deliverBy ?? previous.deliverBy,
    preferredMerchant: next.preferredMerchant ?? previous.preferredMerchant,
    compatibility: next.compatibility ?? previous.compatibility,
    requestedCount: next.requestedCount ?? previous.requestedCount,
    colors: uniqueStrings([...(next.colors ?? []), ...(previous.colors ?? [])]),
    sizes: next.sizes ?? previous.sizes,
    styles: uniqueStrings([...(next.styles ?? []), ...(previous.styles ?? [])]),
    sortBy,
    language: next.language ?? previous.language,
    persona: next.persona ?? previous.persona,
    similarTo: next.similarTo ?? previous.similarTo,
    rawUtterance: `${previous.rawUtterance}; ${utterance}`,
    searchQuery,
  };
}

function uniqueStrings(values: string[]): string[] | undefined {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const next = value.trim().toLowerCase();
    if (!next || seen.has(next)) continue;
    seen.add(next);
    out.push(next);
  }
  return out.length ? out : undefined;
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
  constraints.preferredMerchant =
    extractMerchant(text) ??
    extractBrandOwnSiteRequest(text, constraints.brand) ??
    extractNamedStore(text);

  if (constraints.brand && /\b(duplicate|copy|dupe|like|similar to|alternative to)\b/i.test(text)) {
    constraints.similarTo = { name: constraints.brand };
    constraints.brand = undefined;
    const isShoeBrand = ["converse", "nike", "adidas", "puma", "vans"].includes((constraints.similarTo.name ?? "").toLowerCase());
    if (constraints.productNoun === "shoes" || text.includes("sneaker") || isShoeBrand) {
      constraints.searchQuery = "canvas shoes sneakers";
      constraints.productNoun = "shoes";
      constraints.category = "footwear";
    }
  }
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
  if (looksLikePhoneAsk(utterance)) {
    constraints.category = "electronics";
    constraints.productNoun = "phone";
    constraints.audience = undefined;
    if (!/\b(iphone|phone|pixel|galaxy)\b/i.test(constraints.searchQuery)) {
      constraints.searchQuery = `iphone ${constraints.searchQuery}`.trim();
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

  const requestedCount = parseRequestedCount(utterance);
  if (requestedCount) constraints.requestedCount = requestedCount;
  else if (inferSortBy(utterance) === "best") constraints.requestedCount = 8;

  const colors = parseColors(utterance);
  if (colors.length) {
    constraints.colors = colors;
    if (!colors.some((color) => constraints.searchQuery.toLowerCase().includes(color))) {
      constraints.searchQuery = `${colors.join(" ")} ${constraints.searchQuery}`.trim();
    }
  }

  const excluded = parseExcludedBrands(utterance);
  if (excluded.length) constraints.excludedBrands = excluded;

  const sizes = parseSizes(utterance);
  if (sizes.length) constraints.sizes = sizes;

  const styles = parseStyles(utterance);
  if (styles.length) constraints.styles = styles;

  if (constraints.brand) {
    constraints.brands = [constraints.brand];
  }

  constraints.sortBy = inferSortBy(utterance);
  constraints.persona = inferShopPersona(utterance);
  constraints.language = inferLanguageHint(utterance);

  if (/\b(coding|programmer|development|college)\b/i.test(text) && constraints.productNoun === "laptop") {
    constraints.useCase = constraints.useCase || "coding";
    if (!/\bcoding\b/i.test(constraints.searchQuery)) {
      constraints.searchQuery = `${constraints.searchQuery} coding`.trim();
    }
  }

  return constraints;
}

export function mergeIntent(heuristic: ConstraintSet, llm: ConstraintSet): ConstraintSet {
  const searchQuery = llm.searchQuery || heuristic.searchQuery;
  return {
    rawUtterance: heuristic.rawUtterance,
    searchQuery,
    productNoun: extractProductNoun(searchQuery) || heuristic.productNoun || llm.productNoun,
    audience: heuristic.audience ?? llm.audience,
    category: normalizeCategory(heuristic.category ?? llm.category),
    brand: heuristic.brand || llm.brand,
    maxPrice: heuristic.maxPrice ?? (parseBudget(heuristic.rawUtterance) ? llm.maxPrice : undefined),
    priceIntent: heuristic.priceIntent ?? (heuristic.maxPrice || parseBudget(heuristic.rawUtterance) ? llm.priceIntent : undefined),
    occasion: heuristic.occasion ?? llm.occasion,
    useCase: llm.useCase || heuristic.useCase,
    maxDeliveryDays: heuristic.maxDeliveryDays ?? llm.maxDeliveryDays,
    deliverBy: heuristic.deliverBy ?? llm.deliverBy,
    preferredMerchant: heuristic.preferredMerchant ?? llm.preferredMerchant,
    compatibility: heuristic.compatibility ?? llm.compatibility,
    requestedCount: heuristic.requestedCount ?? llm.requestedCount,
    colors: heuristic.colors?.length ? heuristic.colors : llm.colors,
    sizes: heuristic.sizes?.length ? heuristic.sizes : llm.sizes,
    styles: heuristic.styles?.length ? heuristic.styles : llm.styles,
    clarifyingAsked: heuristic.clarifyingAsked,
    excludedBrands: uniqueStrings([...(heuristic.excludedBrands ?? []), ...(llm.excludedBrands ?? [])]),
    brands: uniqueStrings([...(heuristic.brands ?? []), ...(llm.brands ?? []), heuristic.brand, llm.brand].filter(Boolean) as string[]),
    sortBy: heuristic.sortBy ?? llm.sortBy,
    persona: heuristic.persona ?? llm.persona,
    language: heuristic.language ?? llm.language,
    minPrice: heuristic.minPrice ?? llm.minPrice,
    similarTo: heuristic.similarTo ?? llm.similarTo,
  };
}
