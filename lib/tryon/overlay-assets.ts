import type { Product } from "@/lib/domain/product";

export type LipstickOverlay = {
  type: "lipstick";
  colorHex: string;
  opacity: number;
  shadeName: string;
};

export type JewelryOverlay = {
  type: "earring" | "necklace";
  imageUrl: string;
  scale: number;
  offsetY: number;
  itemName: string;
};

export type OverlayAsset = LipstickOverlay | JewelryOverlay;

/**
 * Clean SVG-based placeholder transparent PNG/SVG graphics for demo AR overlay.
 * Clearly marked as placeholder demo assets.
 */
const EARRING_PLACEHOLDER_SVG = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="100" height="180" viewBox="0 0 100 180" fill="none"><circle cx="50" cy="20" r="12" fill="%23D4AF37" stroke="%23996515" stroke-width="3"/><path d="M50 32 L50 50" stroke="%23D4AF37" stroke-width="4"/><path d="M20 60 C20 45, 80 45, 80 60 L90 110 C90 130, 10 130, 10 110 Z" fill="%23FFD700" stroke="%23B8860B" stroke-width="3"/><circle cx="25" cy="140" r="6" fill="%23D4AF37"/><circle cx="50" cy="145" r="7" fill="%23D4AF37"/><circle cx="75" cy="140" r="6" fill="%23D4AF37"/><circle cx="50" cy="85" r="10" fill="%23DC143C"/></svg>`;

const NECKLACE_PLACEHOLDER_SVG = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150" viewBox="0 0 300 150" fill="none"><path d="M 20 20 Q 150 140 280 20" stroke="%23F5F5DC" stroke-width="12" stroke-dasharray="14,4" fill="none" stroke-linecap="round"/><path d="M 30 30 Q 150 145 270 30" stroke="%23FFD700" stroke-width="3" fill="none"/><circle cx="150" cy="88" r="16" fill="%23FFD700" stroke="%23B8860B" stroke-width="2"/><circle cx="150" cy="88" r="10" fill="%23E6194B"/><circle cx="110" cy="72" r="8" fill="%23FFFFF0" stroke="%23D4AF37" stroke-width="1.5"/><circle cx="190" cy="72" r="8" fill="%23FFFFF0" stroke="%23D4AF37" stroke-width="1.5"/></svg>`;

export const DEFAULT_LIPSTICK_SHADES: Record<string, LipstickOverlay> = {
  ruby: {
    type: "lipstick",
    colorHex: "#D2143A",
    opacity: 0.5,
    shadeName: "Ruby Red",
  },
  berry: {
    type: "lipstick",
    colorHex: "#800020",
    opacity: 0.55,
    shadeName: "Berry Plum",
  },
  nude: {
    type: "lipstick",
    colorHex: "#C77986",
    opacity: 0.45,
    shadeName: "Nude Rose",
  },
};

export const DEFAULT_JEWELRY_ASSETS: Record<string, JewelryOverlay> = {
  jhumka: {
    type: "earring",
    imageUrl: EARRING_PLACEHOLDER_SVG,
    scale: 0.9,
    offsetY: 15,
    itemName: "Oxidised Jhumka Earrings",
  },
  necklace: {
    type: "necklace",
    imageUrl: NECKLACE_PLACEHOLDER_SVG,
    scale: 1.1,
    offsetY: 45,
    itemName: "Pearl Choker Necklace",
  },
};

/**
 * Determines appropriate overlay asset for a given product.
 */
export function getOverlayAssetForProduct(product: Product): OverlayAsset {
  const name = (product.name || "").toLowerCase();
  const cat = (product.category || "").toLowerCase();

  // Check for lipstick/makeup
  if (cat.includes("lipstick") || cat.includes("makeup") || name.includes("lipstick") || name.includes("lip")) {
    if (name.includes("berry") || name.includes("plum")) {
      return DEFAULT_LIPSTICK_SHADES.berry;
    }
    if (name.includes("nude") || name.includes("rose") || name.includes("pink")) {
      return DEFAULT_LIPSTICK_SHADES.nude;
    }
    return DEFAULT_LIPSTICK_SHADES.ruby;
  }

  // Check for necklace
  if (name.includes("necklace") || name.includes("choker") || name.includes("pendant") || cat.includes("necklace")) {
    return DEFAULT_JEWELRY_ASSETS.necklace;
  }

  // Default to earrings / jhumkas for jewellery items
  return DEFAULT_JEWELRY_ASSETS.jhumka;
}
