/**
 * Central taxonomy regex patterns for product classification, search, and intent parsing.
 * Codebase rule: No inline regular expressions for taxonomy logic — all regexes must reside here.
 */

export const CATEGORY_PATTERNS = {
  LIPSTICK: /\b(lipstick|lip\s*balm|lip\s*gloss|lip\s*stain|lip\s*liner|lip\s*tint|lip\s*color)\b/i,
  MAKEUP: /\b(makeup|cosmetic|cosmetics|foundation|blush|mascara|eyeliner|eyeshadow|concealer|bronzer|highlighter|face\s*powder|skincare|lipstick|lip\s*balm|lip\s*gloss|lip\s*stain|lip\s*liner|lip\s*tint)\b/i,
  SHOES: /\b(shoe|shoes|sneaker|sneakers|boot|boots|sandal|sandals|heel|heels|footwear|loafer|loafers|slide|slides|flat|flats|flip-flop|pumps)\b/i,
  ACCESSORIES: /\b(accessory|accessories|bag|handbag|tote|purse|watch|watches|glasses|sunglasses|eyewear|hat|cap|belt|jewelry|necklace|earring|earrings|ring|scarf|wallet|backpack)\b/i,
  CLOTHING: /\b(clothing|apparel|wear|shirt|t-shirt|tee|pants|trousers|dress|dresses|jacket|coat|top|bottom|jeans|hoodie|sweater|skirt|suit|blazer|shorts|kurta|saree|ethnic)\b/i,
};
