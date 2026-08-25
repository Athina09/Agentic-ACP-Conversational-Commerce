import type { Product } from "@/lib/domain/product";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";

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
  "da",
  "recommend",
  "good",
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
]);

const PURPOSE =
  /\bfor\s+(?:an?\s+)?(?:job\s+)?(?:interview|panel|placement|diwali|deepavali|festive|navratri|eid|office|wedding|sangeet|college|work|puja|pooja|party)\b/gi;

const BRANDS = [
  "mother dairy",
  "maybelline",
  "nandini",
  "britannia",
  "nestle",
  "nivea",
  "lakme",
  "amul",
  "parle",
  "nike",
  "adidas",
  "puma",
  "bata",
  "boat",
  "samsung",
  "oneplus",
];

const GENDER_TOKENS = new Set(["women", "woman", "womens", "men", "man", "mens", "ladies", "gents", "female", "male"]);

const NOUN_KEYS = [
  "milk",
  "atta",
  "paneer",
  "curd",
  "oil",
  "kurti",
  "kurtis",
  "kurta",
  "saree",
  "jeans",
  "shirt",
  "shoes",
  "shoe",
  "oxford",
  "oxfords",
  "chappal",
  "sandal",
  "umbrella",
  "sunscreen",
  "lipstick",
  "serum",
  "bodycon",
  "dress",
  "pepper",
  "spice",
  "spices",
  "masala",
  "paste",
  "ginger",
  "garlic",
];

const NOUN_NORMALIZE: Record<string, string> = {
  kurti: "kurta",
  kurtis: "kurta",
  kurtas: "kurta",
  oxford: "shoes",
  oxfords: "shoes",
  shoe: "shoes",
  sarees: "saree",
  sari: "saree",
  bodycon: "dress",
  dresses: "dress",
  spices: "spice",
  chilli: "spice",
  chili: "spice",
};

export function fixShopTypos(utterance: string) {
  let q = utterance
    .replace(/\bloace\b/gi, "lace")
    .replace(/\breco+[aeo]*m+e*n*d\b/gi, "recommend")
    .replace(/\b(shos|shose|showes|shoee)\b/gi, "shoes")
    .replace(/\brup+e*s+\b/gi, "rupees");
  if (
    /\bhoe\b/i.test(q) &&
    /\b(lace|laces|lace[- ]?up|office|meeting|formal|recommend|oxford|shoe|with)\b/i.test(q)
  ) {
    q = q.replace(/\bhoe\b/gi, "shoe");
  }
  return q;
}

export function looksLikeFootwear(utterance: string) {
  const text = fixShopTypos(utterance).toLowerCase();
  return /\b(shoes?|oxfords?|footwear|sneakers?|loafers?|sandals?|chappals?|lace[- ]?ups?)\b/.test(
    text
  );
}

export function extractAudience(text: string): "women" | "men" | undefined {
  const hay = text.toLowerCase();
  if (/\b(women|woman|womens|ladies|lady|female)\b/.test(hay)) return "women";
  if (/\b(men|mens|man|gents|male)\b/.test(hay)) return "men";
  return undefined;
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

export function extractBrand(text: string): string | undefined {
  return BRANDS.find((brand) => containsTerm(text, brand));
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
  q = q.replace(
    /\b(i need|i want|i'm looking for|im looking for|looking for|look for|search for|get me|buy me|find me|show me|can you|please)\b/gi,
    " "
  );
  q = q.replace(/\b(tomorrow delivery|same day|next day|kal tak)\b/gi, " ");
  q = q.replace(/[^a-z0-9+\s]/g, " ");
  q = q.replace(/\s+/g, " ").trim();
  const kept = q
    .split(" ")
    .filter((token) => token && !STOPWORDS.has(token));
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
