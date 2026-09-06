/**
 * Map a shopper utterance to one of the interview categories.
 *
 * Reuses the project taxonomy (`inferCategory`, `extractProductNoun`,
 * `NOUN_NORMALIZE`) and then narrows to the keys in `categoryAttributes`.
 * Anything unrecognised returns `null` — the engine then asks the LLM to
 * generate a schema, or asks the shopper what they mean.
 */

import { inferCategory } from "@/lib/domain/taxonomy";
import { extractProductNoun } from "@/lib/domain/shopping/search-query";
import { KNOWN_CATEGORIES } from "@/lib/domain/product-conversation/category-schemas";

const NOUN_TO_CATEGORY: Record<string, string> = {
  shoe: "shoes",
  shoes: "shoes",
  sneaker: "shoes",
  sneakers: "shoes",
  oxford: "shoes",
  oxfords: "shoes",
  loafer: "shoes",
  sandal: "shoes",
  chappal: "shoes",
  heel: "shoes",
  heels: "shoes",
  boot: "shoes",
  boots: "shoes",
  saree: "saree",
  sarees: "saree",
  sari: "saree",
  dress: "dress",
  dresses: "dress",
  gown: "dress",
  frock: "dress",
  phone: "phone",
  iphone: "phone",
  smartphone: "phone",
  mobile: "phone",
  laptop: "laptop",
  notebook: "laptop",
  macbook: "laptop",
  ultrabook: "laptop",
  chromebook: "laptop",
  sofa: "furniture",
  couch: "furniture",
  furniture: "furniture",
  table: "furniture",
  chair: "furniture",
  bed: "furniture",
  wardrobe: "furniture",
  mattress: "furniture",
  desk: "furniture",
  bookshelf: "furniture",
  refrigerator: "appliance",
  fridge: "appliance",
  washing: "appliance",
  washer: "appliance",
  ac: "appliance",
  "air-conditioner": "appliance",
  microwave: "appliance",
  dishwasher: "appliance",
  oven: "appliance",
  geyser: "appliance",
  purifier: "appliance",
};

const KEYWORD_RULES: [RegExp, string][] = [
  [/\b(shoe|sneaker|footwear|loafer|sandal|chappal|heels?|boots?)\b/i, "shoes"],
  [/\b(saree|sari)\b/i, "saree"],
  [/\b(dress|gown|frock|maxi dress|bodycon)\b/i, "dress"],
  [/\b(iphone|smartphone|mobile phone|android phone|\bphone\b)\b/i, "phone"],
  [/\b(laptop|notebook|macbook|ultrabook|chromebook)\b/i, "laptop"],
  [/\b(sofa|couch|dining table|wardrobe|bed frame|mattress|bookshelf|recliner|\bfurniture\b)\b/i, "furniture"],
  [
    /\b(refrigerator|fridge|washing machine|air conditioner|\bac\b|microwave|dishwasher|water purifier|geyser|chimney)\b/i,
    "appliance",
  ],
];

const CATEGORY_TO_INTERVIEW: Record<string, string> = {
  footwear: "shoes",
  ethnic: "saree",
  electronics: "phone",
  home: "furniture",
};

export type CategoryDetection = {
  /** Interview category key, or null when unknown. */
  category: string | null;
  /** Best-effort product noun for prompts / query building. */
  productNoun: string | null;
  /** How confident we are: "high" from a direct noun/keyword, "low" from a loose taxonomy bucket. */
  confidence: "high" | "low" | "none";
};

export function detectCategory(utterance: string): CategoryDetection {
  const text = utterance.toLowerCase();
  const noun = extractProductNoun(text) ?? null;

  if (noun && NOUN_TO_CATEGORY[noun]) {
    return { category: NOUN_TO_CATEGORY[noun], productNoun: noun, confidence: "high" };
  }

  for (const [pattern, category] of KEYWORD_RULES) {
    if (pattern.test(text)) {
      return { category, productNoun: noun ?? category, confidence: "high" };
    }
  }

  const taxonomy = inferCategory(text);
  if (taxonomy && CATEGORY_TO_INTERVIEW[taxonomy]) {
    return { category: CATEGORY_TO_INTERVIEW[taxonomy], productNoun: noun, confidence: "low" };
  }
  if (taxonomy && KNOWN_CATEGORIES.includes(taxonomy)) {
    return { category: taxonomy, productNoun: noun, confidence: "low" };
  }

  return { category: null, productNoun: noun, confidence: "none" };
}

/**
 * True when a follow-up answer actually names a different product than the
 * session is currently about (so the engine should reset, not merge).
 */
export function isDifferentProductQuery(
  text: string,
  currentCategory: string | null,
  currentNoun: string | null
): boolean {
  const detection = detectCategory(text);
  if (detection.confidence !== "high") return false;
  if (!detection.category) return false;
  if (currentCategory && detection.category !== currentCategory) return true;
  if (
    currentNoun &&
    detection.productNoun &&
    detection.productNoun !== currentNoun &&
    NOUN_TO_CATEGORY[detection.productNoun] &&
    NOUN_TO_CATEGORY[detection.productNoun] !== currentCategory
  ) {
    return true;
  }
  return false;
}
