/** Wearables that belong in the Fitting Room rack (not beauty/grocery/etc.). */
const WEARABLE_RE =
  /\b(dress|dresses|gown|saree|sari|lehenga|kurta|kurti|kurtis|sherwani|dupatta|salwar|jacket|jackets|blazer|coat|hoodie|shirt|shirts|t-?shirt|tee|jeans|pant|pants|trouser|chino|top|tops|skirt|costume|costumes|outfit|apparel|clothing|outerwear|ethnic|anarkali|suit|blouse)\b/i;

const NON_WEARABLE_RE =
  /\b(roll[\s-]?on|deodorant|serum|shampoo|soap|wash|skincare|lipstick|makeup|perfume|grocery|milk|atta|phone|laptop|earbud|shoe|sneaker|sandal)\b/i;

export function isFittingRoomWearable(category: string, name: string): boolean {
  const text = `${category || ""} ${name || ""}`.trim();
  if (!text) return false;
  if (NON_WEARABLE_RE.test(text) && !WEARABLE_RE.test(text)) return false;
  if (WEARABLE_RE.test(text)) return true;
  const cat = category.toLowerCase();
  return (
    cat === "clothing" ||
    cat === "ethnic" ||
    cat === "outerwear" ||
    cat === "fashion" ||
    cat === "apparel"
  );
}
