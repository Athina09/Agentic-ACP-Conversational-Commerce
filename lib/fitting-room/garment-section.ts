import type { FittingProduct } from "@/lib/fitting-room/products";

/**
 * Ordered classifier — first match wins. Pieces pinned from chat carry a
 * generic category ("shopping"), so the section is inferred from the name.
 * Keep saree/lehenga ahead of blouse/skirt so a "saree with running blouse"
 * lands in Sarees, not Tops.
 */
const SECTION_RULES: Array<[RegExp, string]> = [
  [/\b(saree|sari|kasavu)\b/i, "Sarees"],
  [/\b(lehenga|lehanga|ghagra|chaniya|choli)\b/i, "Lehenga"],
  [/\b(anarkali|salwar|sherwani|churidar)\b/i, "Suits"],
  [/\b(kurti|kurtis|kurta|kurtas)\b/i, "Kurtis"],
  [/\bblazer\b/i, "Blazers"],
  [/\b(nehru\s*jacket|bomber|windcheater|windbreaker|puffer|parka|jackets?)\b/i, "Jackets"],
  [/\b(overcoat|trench|coats?)\b/i, "Coats"],
  [/\b(hoodie|sweatshirt|sweater|pullover)\b/i, "Sweatshirts"],
  [/\b(gown|dress|dresses|frock)\b/i, "Dresses"],
  [/\b(t-?shirts?|tees?)\b/i, "T-Shirts"],
  [/\bshirts?\b/i, "Shirts"],
  [/\bjeans?\b/i, "Jeans"],
  [/\b(trousers?|chinos?|pants?|joggers)\b/i, "Trousers"],
  [/\bskirts?\b/i, "Skirts"],
  [/\b(blouse|crop\s*top|tops?)\b/i, "Tops"],
  [/\bcostumes?\b/i, "Costumes"],
  [/\bsuits?\b/i, "Suits"],
];

/** Category values too vague to use as a section heading. */
const GENERIC_CATEGORY =
  /^(shopping|fashion|clothing|apparel|ethnic|outerwear|wearable|all|other|misc|general)?$/i;

/** Human-readable Fitting Room section for a pinned piece. */
export function garmentSection(
  product: Pick<FittingProduct, "name" | "category">
): string {
  const haystack = `${product.category || ""} ${product.name || ""}`;
  for (const [re, label] of SECTION_RULES) {
    if (re.test(haystack)) return label;
  }
  const cat = (product.category || "").trim();
  if (cat && !GENERIC_CATEGORY.test(cat)) {
    return cat.charAt(0).toUpperCase() + cat.slice(1);
  }
  return "Other";
}
