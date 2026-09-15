/**
 * Deterministic search-query generation from collected attributes.
 *
 * Used when the LLM did not supply queries (fallback path), and to guarantee at
 * least one solid query even when the model's list is thin.
 *
 * The provider search is a marketplace keyword match, so queries must read like
 * something a shopper would type: 3–7 words, no duplicated nouns, a plain
 * "under ₹X" for budget (never "between ₹X and ₹Y"), and one deliberately broad
 * net so a result set always comes back.
 */

import type { BudgetValue, ProductSearchSession } from "@/lib/domain/product-conversation/types";
import { attributeLabel } from "@/lib/domain/product-conversation/category-schemas";

function money(value: number, currency: string): string {
  if (currency === "INR") return `₹${Math.round(value).toLocaleString("en-IN")}`;
  return `${currency} ${Math.round(value)}`;
}

/** Plain "under ₹X" — provider search does not understand ranges. */
function underPhrase(budget: BudgetValue | undefined): string {
  if (!budget) return "";
  if (budget.max > 0 && budget.max < Number.MAX_SAFE_INTEGER) return `under ${money(budget.max, budget.currency)}`;
  return "";
}

function budgetSummary(budget: BudgetValue | undefined): string {
  if (!budget) return "";
  const hasMax = budget.max > 0 && budget.max < Number.MAX_SAFE_INTEGER;
  if (budget.min > 0 && hasMax) return `${money(budget.min, budget.currency)}–${money(budget.max, budget.currency)}`;
  if (hasMax) return `under ${money(budget.max, budget.currency)}`;
  if (budget.min > 0) return `above ${money(budget.min, budget.currency)}`;
  return "";
}

function asText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") return String(value);
  return "";
}

function countryPhrase(country: string): string {
  const map: Record<string, string> = { IN: "India", US: "USA", GB: "UK", AE: "UAE" };
  return map[country.toUpperCase()] ?? country;
}

/** Collapse repeated words ("shoes sneakers" stays, "sneakers sneakers" -> "sneakers"). */
function tidy(parts: Array<string | undefined | null>): string {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const part of parts) {
    if (!part) continue;
    for (const raw of String(part).split(/\s+/)) {
      const word = raw.trim();
      if (!word) continue;
      const key = word.toLowerCase().replace(/[.,]/g, "");
      if (key && seen.has(key)) continue;
      if (key) seen.add(key);
      words.push(word);
    }
  }
  return words.join(" ").trim();
}

/** Marketplace-friendly base noun per interview category (a shopper types "smartphone", not "phone"). */
const CATEGORY_NOUN: Record<string, string> = {
  phone: "smartphone",
  laptop: "laptop",
  saree: "saree",
  dress: "dress",
  shoes: "shoes",
  furniture: "furniture",
  appliance: "",
};

/**
 * The noun phrase a shopper would lead with: audience + the most specific type
 * we know, without stacking the generic category on top of it.
 */
/** Trim conversational filler / obvious typos so a raw query can seed the search. */
function cleanQueryText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(i|we)\s+(need|want|am looking for|'?m looking for|would like)\b/g, " ")
    .replace(/\b(please|show me|get me|find me|suggest|recommend|looking for|need|want)\b/g, " ")
    .replace(/\bbalck\b/g, "black")
    .replace(/\bblak\b/g, "black")
    .replace(/\bformals?\b/g, "formal")
    .replace(/\bpant\b/g, "pants")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function headPhrase(session: ProductSearchSession): string {
  const audience = asText(session.attributes.targetUser);
  const audienceWord = /^(men|women|kids|unisex)$/i.test(audience)
    ? { men: "men's", women: "women's", kids: "kids", unisex: "unisex" }[audience.toLowerCase()]
    : "";
  const specific =
    asText(session.attributes.shoeType) ||
    asText(session.attributes.dressType) ||
    asText(session.attributes.furnitureType) ||
    asText(session.attributes.applianceType) ||
    "";
  const categoryNoun = (session.category && CATEGORY_NOUN[session.category]) || undefined;
  // For a known category, lead with the marketplace noun / product name. For an
  // unknown one, the raw query ("black formal pants") carries more than a lone
  // extracted noun ("pants") — so seed from it.
  const noun = session.category
    ? categoryNoun || session.normalizedProductName?.trim() || session.category || ""
    : cleanQueryText(session.originalQuery) ||
      session.normalizedProductName?.trim() ||
      "";
  const base = specific || noun;
  return tidy([audienceWord, base]) || cleanQueryText(session.originalQuery) || session.originalQuery;
}

/** Attributes worth putting in a query, most search-worthy first. */
function keywordAttributes(session: ProductSearchSession): string[] {
  const keys = [
    "preferredBrand",
    "brand",
    "colour",
    "material",
    "style",
    "primaryUsage",
    "occasion",
    "energyRating",
    "capacity",
  ];
  const out: string[] = [];
  for (const key of keys) {
    const value = asText(session.attributes[key]);
    if (value && value.length <= 24) out.push(value);
  }
  return out;
}

export function buildSearchQueries(session: ProductSearchSession): string[] {
  const head = headPhrase(session);
  const attrs = keywordAttributes(session);
  const budget = session.attributes.budget as BudgetValue | undefined;
  const under = underPhrase(budget);
  const size = asText(session.attributes.size);
  const place = countryPhrase(session.country);
  // Free-text refinements the shopper typed ("waterproof", "for wide feet").
  const extra = asText(session.attributes.keywords);

  const candidates: string[] = [
    // 1. Precise: colour/style + head + brand + budget + free-text refinement
    tidy([attrs[0], head, extra, attrs[1], under, place]),
    // 2. Intent: "buy <head> <occasion> under ₹X online"
    tidy(["buy", head, extra, asText(session.attributes.occasion) || attrs[1], under, "online"]),
    // 3. Social proof + size (size lives in exactly one query)
    tidy(["best", head, extra, size, under]),
    // 4. Broad safety net — no budget, guarantees a result set
    tidy([attrs[0], head, extra, place]),
    // 5. Category-specific synonym
    synonymQuery(session, head, under, place),
  ];

  const seen = new Set<string>();
  const out: string[] = [];
  for (const query of candidates) {
    const norm = query.replace(/\s+/g, " ").trim();
    const key = norm.toLowerCase();
    if (norm.split(" ").length < 2 || seen.has(key)) continue;
    seen.add(key);
    out.push(norm);
    if (out.length >= 5) break;
  }
  return out;
}

/** Short retrieval queries; the full interview stays on the session for ranking. */
export function buildCatalogQueries(session: ProductSearchSession): string[] {
  const head = headPhrase(session);
  const brand = asText(session.attributes.preferredBrand) || asText(session.attributes.brand);
  const ram = asText(session.attributes.ram).replace(/(\d+)\s*gb\b/i, "$1 GB");
  const spec = session.category === "laptop" ? ram : "";
  return Array.from(new Set([
    tidy([brand, head, spec]),
    tidy([brand, head]),
  ])).filter(Boolean);
}

function synonymQuery(
  session: ProductSearchSession,
  head: string,
  under: string,
  place: string
): string {
  const a = session.attributes;
  switch (session.category) {
    case "shoes":
      return tidy([asText(a.colour), head, "shoes", under]);
    case "saree":
      return tidy(["buy", asText(a.style) || asText(a.material), "saree", asText(a.occasion), under, "online"]);
    case "dress":
      return tidy([asText(a.colour), head, "dress", asText(a.occasion), under]);
    case "phone":
      return tidy([
        asText(a.preferredBrand) || "best",
        "smartphone",
        asText(a.storage),
        asText(a.primaryUsage) ? `for ${asText(a.primaryUsage)}` : "",
        under,
        place,
      ]);
    case "laptop":
      return tidy(["best laptop for", asText(a.primaryUsage) || "work", asText(a.ram), under, place]);
    case "furniture":
      return tidy([asText(a.material), head, asText(a.room), under]);
    case "appliance":
      return tidy([asText(a.brand), head, asText(a.capacity), under]);
    default:
      return tidy(["compare", head, under, place]);
  }
}

/** Short, human summary of collected preferences for the results header. */
export function summarizePreferences(session: ProductSearchSession): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(session.attributes)) {
    if (key === "budget") {
      const phrase = budgetSummary(value as BudgetValue);
      if (phrase) parts.push(phrase);
      continue;
    }
    const text = asText(value);
    if (text) parts.push(`${attributeLabel(key)}: ${text}`);
  }
  return parts.join(" · ");
}
