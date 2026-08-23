import { TryOnCategory } from "./types";

/**
 * Classifies product category and product name strings into a structured TryOnCategory.
 * Categories:
 * - clothing/shoes/accessories -> Fashion Try-On path
 * - makeup/lipstick -> Makeup Try-On path
 * - other -> Fallback
 */
export function classifyProductCategory(
  productCategory: string,
  productName: string
): TryOnCategory {
  const text = `${productCategory || ""} ${productName || ""}`.toLowerCase().trim();

  if (
    text.includes("lipstick") ||
    text.includes("lip balm") ||
    text.includes("lip gloss") ||
    text.includes("lip stain") ||
    text.includes("lip liner") ||
    text.includes("lip tint")
  ) {
    return "lipstick";
  }

  if (
    text.includes("makeup") ||
    text.includes("cosmetic") ||
    text.includes("foundation") ||
    text.includes("blush") ||
    text.includes("mascara") ||
    text.includes("eyeliner") ||
    text.includes("eyeshadow") ||
    text.includes("concealer") ||
    text.includes("bronzer") ||
    text.includes("highlighter") ||
    text.includes("powder") ||
    text.includes("skincare")
  ) {
    return "makeup";
  }

  if (
    text.includes("shoe") ||
    text.includes("sneaker") ||
    text.includes("boot") ||
    text.includes("sandal") ||
    text.includes("heel") ||
    text.includes("footwear") ||
    text.includes("loafers") ||
    text.includes("slides") ||
    text.includes("flats")
  ) {
    return "shoes";
  }

  if (
    text.includes("accessory") ||
    text.includes("accessories") ||
    text.includes("bag") ||
    text.includes("handbag") ||
    text.includes("tote") ||
    text.includes("purse") ||
    text.includes("watch") ||
    text.includes("glasses") ||
    text.includes("sunglasses") ||
    text.includes("hat") ||
    text.includes("cap") ||
    text.includes("belt") ||
    text.includes("jewelry") ||
    text.includes("necklace") ||
    text.includes("earring") ||
    text.includes("ring") ||
    text.includes("scarf")
  ) {
    return "accessories";
  }

  if (
    text.includes("clothing") ||
    text.includes("apparel") ||
    text.includes("wear") ||
    text.includes("shirt") ||
    text.includes("t-shirt") ||
    text.includes("tee") ||
    text.includes("pants") ||
    text.includes("trousers") ||
    text.includes("dress") ||
    text.includes("jacket") ||
    text.includes("coat") ||
    text.includes("top") ||
    text.includes("bottom") ||
    text.includes("jeans") ||
    text.includes("hoodie") ||
    text.includes("sweater") ||
    text.includes("skirt") ||
    text.includes("suit") ||
    text.includes("blazer") ||
    text.includes("shorts")
  ) {
    return "clothing";
  }

  return "other";
}
