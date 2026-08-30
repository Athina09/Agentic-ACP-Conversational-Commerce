export type TryOnCategory =
  | "clothing"
  | "shoes"
  | "accessories"
  | "makeup"
  | "lipstick"
  | "other";

import { CATEGORY_PATTERNS } from "@/lib/taxonomy";


/**
 * Classifies product category and product name strings into a structured TryOnCategory.
 * Uses centralized taxonomy patterns from lib/taxonomy.ts (no inline regex).
 */
export function classifyProductCategory(
  productCategory: string,
  productName: string
): TryOnCategory {
  const text = `${productCategory || ""} ${productName || ""}`.trim();

  if (CATEGORY_PATTERNS.LIPSTICK.test(text)) {
    return "lipstick";
  }

  if (CATEGORY_PATTERNS.MAKEUP.test(text)) {
    return "makeup";
  }

  if (CATEGORY_PATTERNS.SHOES.test(text)) {
    return "shoes";
  }

  if (CATEGORY_PATTERNS.ACCESSORIES.test(text)) {
    return "accessories";
  }

  if (CATEGORY_PATTERNS.CLOTHING.test(text)) {
    return "clothing";
  }

  return "other";
}

/**
 * Helper to determine if a product category/name supports Virtual Try-On.
 */
export function isTryOnSupportedCategory(category: string, name: string): boolean {
  const classified = classifyProductCategory(category, name);
  return classified !== "other";
}

/**
 * Helper to determine if a product category/name supports Real-Time Live AR Camera Overlay (jewellery & cosmetics).
 */
export function isLiveTryOnSupportedCategory(category: string, name: string): boolean {
  const text = `${category || ""} ${name || ""}`.toLowerCase();
  const classified = classifyProductCategory(category, name);

  if (classified === "lipstick" || classified === "makeup") {
    return true;
  }

  if (
    category.toLowerCase().includes("jewel") ||
    text.includes("jhumka") ||
    text.includes("earring") ||
    text.includes("necklace") ||
    text.includes("pendant") ||
    text.includes("jewel")
  ) {
    return true;
  }

  return false;
}

