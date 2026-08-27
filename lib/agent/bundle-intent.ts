import { parseBudget } from "@/lib/domain/shopping/intent";
import { extractAudience, inferOccasion } from "@/lib/domain/taxonomy";

export interface BundleConstraintSet {
  occasion?: string;
  useCase?: string;
  totalBudget?: number;
  requiredCategories: string[];
  audience?: "women" | "men";
  rawUtterance: string;
}

const BUNDLE_SIGNALS =
  /\b(outfit|kit|set|look|bundle|everything|pack|collection|gear)\b/i;

export const OCCASION_CATEGORY_MAP: Record<string, string[]> = {
  interview: ["clothing", "footwear", "accessories"],
  office: ["clothing", "footwear", "accessories"],
  formal: ["clothing", "footwear", "accessories"],
  monsoon: ["outerwear", "accessories", "footwear"],
  festive: ["ethnic", "footwear", "jewellery"],
  wedding: ["ethnic", "footwear", "jewellery"],
  trek: ["clothing", "footwear", "accessories"],
  outdoor: ["clothing", "footwear", "accessories"],
  beach: ["clothing", "footwear", "accessories"],
  college: ["clothing", "footwear", "accessories"],
  casual: ["clothing", "footwear", "accessories"],
};

export function isBundleRequest(utterance: string): boolean {
  const text = utterance.trim().toLowerCase();
  if (BUNDLE_SIGNALS.test(text)) return true;
  if (
    /\b(put together|build|get me|need)\b/i.test(text) &&
    /\b(and|with|plus|\+)\b/i.test(text)
  ) {
    return true;
  }
  return false;
}

export function parseBundleIntent(utterance: string): BundleConstraintSet | null {
  if (!isBundleRequest(utterance)) return null;

  const budget = parseBudget(utterance);
  const totalBudget = budget?.maxPrice;
  const occasion = inferOccasion(utterance);
  const audience = extractAudience(utterance);

  let requiredCategories: string[] = [];
  if (occasion && OCCASION_CATEGORY_MAP[occasion]) {
    requiredCategories = [...OCCASION_CATEGORY_MAP[occasion]];
  } else {
    // Default categories for a standard outfit/kit bundle
    requiredCategories = ["clothing", "footwear", "accessories"];
  }

  const useCase = occasion ? `${occasion} bundle` : "custom bundle";

  return {
    occasion,
    useCase,
    totalBudget,
    requiredCategories,
    audience,
    rawUtterance: utterance,
  };
}
