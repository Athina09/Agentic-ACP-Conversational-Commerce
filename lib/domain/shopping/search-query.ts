import type { Product } from "@/lib/domain/product";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import {
  BRANDS,
  FOOTWEAR_PATTERN,
  MERCHANT_NAMES,
  NOUN_NORMALIZE,
  PRODUCT_NOUNS,
  fixMerchantTypos,
} from "@/lib/domain/taxonomy";

const STOPWORDS = new Set([
  "i",
  "me",
  "my",
  "a",
  "an",
  "the",
  "for",
  "to",
  "of",
  "and",
  "or",
  "please",
  "need",
  "want",
  "get",
  "buy",
  "find",
  "show",
  "looking",
  "some",
  "any",
  "with",
  "from",
  "in",
  "on",
  "at",
  "it",
  "this",
  "that",
  "can",
  "you",
  "us",
  "we",
  "under",
  "below",
  "less",
  "than",
  "max",
  "budget",
  "within",
  "around",
  "rs",
  "inr",
  "rupees",
  "rupee",
  "delivery",
  "tomorrow",
  "today",
  "urgent",
  "asap",
  "fast",
  "faster",
  "what",
  "which",
  "who",
  "when",
  "where",
  "why",
  "how",
  "should",
  "would",
  "could",
  "shall",
  "will",
  "is",
  "are",
  "was",
  "were",
  "am",
  "be",
  "been",
  "being",
  "do",
  "does",
  "did",
  "week",
  "quick",
  "same",
  "day",
  "aaj",
  "kal",
  "tak",
  "im",
  "i'm",
  "looking",
  "cheaper",
  "sasta",
  "lower",
  "something",
  "nearby",
  "instead",
  "kulla",
  "venum",
  "enakku",
  "kudu",
  "panna",
  "mujhe",
  "chahiye",
  "best",
  "top",
  "college",
  "ku",
  "use",
  "da",
  "recommend",
  "good",
  "suggest",
  "suggested",
  "suggestion",
  "sort",
  "kind",
  "kinda",
  "type",
  "wanna",
  "wanan",
  "look",
  "find",
  "search",
  "itself",
  "available",
  "blinkit",
  "zepto",
  "amazon",
  "flipkart",
  "myntra",
  "nykaa",
  "swiggy",
  "instamart",
  "bigbasket",
  "jiomart",
  "dmart",
  "minutes",
  "needs",
  "based",
  "birthday",
]);

const PURPOSE =
  /\bfor\s+(?:an?\s+)?(?:job\s+)?(?:interview|panel|placement|diwali|deepavali|festive|navratri|eid|office|wedding|sangeet|college|work|puja|pooja|party|birthday)\b/gi;

const GENDER_TOKENS = new Set(["women", "woman", "womens", "men", "man", "mens", "ladies", "gents", "female", "male"]);

const NOUN_KEYS: string[] = [...PRODUCT_NOUNS];

export function fixShopTypos(utterance: string) {
  let q = fixMerchantTypos(utterance)
    .replace(/\bmwe\b/gi, "me")
    .replace(/\balabum\b/gi, "album")
    .replace(/\balbumns?\b/gi, "album")
    .replace(/\bvyni+l\b/gi, "vinyl")
    .replace(/\bloace\b/gi, "lace")
    .replace(/\breco+[aeo]*m+e*n*d\b/gi, "recommend")
    .replace(/\b(shos|shose|showes|shoee|hsoes|sohes|shoes|shoess)\b/gi, "shoes")
    .replace(/\brup+e*s+\b/gi, "rupees")
    .replace(/\bchi+ffon\b/gi, "chiffon")
    .replace(/\bch[ie]ffon\b/gi, "chiffon")
    .replace(/\b(iohones|iohone|iphones|iphon|ipohne|i[\s-]?phones?)\b/gi, "iphone")
    .replace(/\bgeorget+e\b/gi, "georgette");
  if (
    /\bhoe\b/i.test(q) &&
    /\b(lace|laces|lace[- ]?up|office|meeting|formal|recommend|oxford|shoe|with)\b/i.test(q)
  ) {
    q = q.replace(/\bhoe\b/gi, "shoe");
  }
  return q;
}

export function looksLikeFootwear(utterance: string) {
  return FOOTWEAR_PATTERN.test(fixShopTypos(utterance).toLowerCase());
}

const PHONE_PATTERN =
  /\b(iphones?|phones?|smartphones?|mobiles?|pixel|galaxy|oneplus|redmi|ipads?)\b/i;

export function looksLikePhoneAsk(utterance: string) {
  return PHONE_PATTERN.test(fixShopTypos(utterance).toLowerCase());
}

export function extractFabric(text: string): string | undefined {
  const match = fixShopTypos(text).toLowerCase().match(
    /\b(chiffon|georgette|silk|cotton|linen|satin|organza|crepe|banarasi|kanjeevaram|kanjivaram)\b/
  );
  return match?.[1];
}

export function normalizeProductNoun(token?: string): string | undefined {
  if (!token) return undefined;
  return NOUN_NORMALIZE[token] ?? token;
}

export function containsTerm(haystack: string, term: string): boolean {
  const needle = term.trim().toLowerCase();
  if (needle.length < 2) return false;
  const hay = haystack.toLowerCase();
  const variants = new Set([needle]);
  if (needle.endsWith("ies") && needle.length > 4) variants.add(`${needle.slice(0, -3)}y`);
  else if (needle.endsWith("s") && needle.length > 3) variants.add(needle.slice(0, -1));
  else variants.add(`${needle}s`);
  return Array.from(variants).some((variant) => {
    const escaped = variant.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, "i").test(hay);
  });
}

function isNegatedMention(text: string, brand: string): boolean {
  const hay = text.toLowerCase();
  const escaped = brand.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b(?:no|not|never|without|skip|avoid|hate|don't like|dont like|i don't like|i dont like)\\s+${escaped}\\b`, "i").test(
    hay
  );
}

export function extractBrand(text: string): string | undefined {
  const mentioned = BRANDS.filter((brand) => containsTerm(text, brand));
  return mentioned.find((brand) => !isNegatedMention(text, brand)) ?? mentioned[0];
}

const CHATTER = new Set([
  "cheaper",
  "something",
  "nearby",
  "raise",
  "budget",
  "style",
  "different",
  "try",
  "show",
  "more",
  "festive",
  "print",
  "first",
  "one",
  "instead",
  "cream",
  "full",
  "mins",
  "today",
  "tomorrow",
  "please",
  "bit",
  "another",
]);

export function extractProductNoun(searchQuery: string): string | undefined {
  const tokens = queryTokens(searchQuery);
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    if (GENDER_TOKENS.has(tokens[i]) || CHATTER.has(tokens[i])) continue;
    if (NOUN_KEYS.includes(tokens[i])) return normalizeProductNoun(tokens[i]);
  }
  return undefined;
}

export function extractSearchQuery(utterance: string): string {
  let q = fixShopTypos(utterance).toLowerCase();
  q = q.replace(/[₹,]/g, " ");
  q = q.replace(/\brup+e*s+\b/gi, "rupees");
  q = q.replace(
    /(?:under|below|less than|max|budget of|within|around|about|near|approx(?:imately)?|for|at)\s*(?:rs\.?|inr)?\s*\d+(?:\.\d+)?\s*k?\b/gi,
    " "
  );
  q = q.replace(/\b(?:rs\.?|inr)\s*\d+(?:\.\d+)?\s*k?\b/gi, " ");
  q = q.replace(/\b\d+(?:\.\d+)?\s*(?:rs|inr|rupees|k)\b/gi, " ");
  q = q.replace(/\b\d{3,7}\b/g, " ");
  q = q.replace(PURPOSE, " ");
  q = q.replace(/\b(sort|kind|type)\s+of\b/gi, " ");
  q = q.replace(
    /\b(i need|i want|i'm looking for|im looking for|looking for|look for|search for|get me|buy me|find me|show me|can you|please|suggest|recommend)\b/gi,
    " "
  );
  q = q.replace(/\b(tomorrow delivery|same day|next day|kal tak)\b/gi, " ");
  q = q.replace(/[^a-z0-9+\s]/g, " ");
  q = q.replace(/\s+/g, " ").trim();
  const kept = q
    .split(" ")
    .filter((token) => token && !STOPWORDS.has(token) && !MERCHANT_NAMES[token]);
  return kept.join(" ");
}

export function queryTokens(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));
}

export function catalogSearchQuery(constraints: ConstraintSet): string {
  const explicit = constraints.searchQuery?.trim();
  if (explicit) return explicit;
  return extractSearchQuery(constraints.rawUtterance);
}

export function nameMatchScore(product: Product, tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const haystack = `${product.name} ${product.description}`.toLowerCase();
  let hits = 0;
  for (const token of tokens) {
    if (haystack.includes(token)) hits += 1;
  }
  const head = tokens[tokens.length - 1];
  if (product.name.toLowerCase().includes(head)) hits += 1;
  return hits / (tokens.length + 1);
}

export function matchesSearchTokens(product: Product, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const name = product.name.toLowerCase();
  if (tokens.length === 1) return name.includes(tokens[0]);
  if (tokens.length <= 3) return tokens.every((token) => name.includes(token));
  const head = tokens[tokens.length - 1];
  if (!name.includes(head)) return false;
  const hits = tokens.filter((token) => name.includes(token)).length;
  return hits >= Math.ceil(tokens.length * 0.6);
}

export function filterRelevantProducts(products: Product[], tokens: string[]): Product[] {
  if (tokens.length === 0) return products;
  const matched = products.filter((product) => matchesSearchTokens(product, tokens));
  if (matched.length > 0) return matched;
  const head = tokens[tokens.length - 1];
  const loose = products.filter((product) => product.name.toLowerCase().includes(head));
  return loose.length > 0 ? loose : [];
}
