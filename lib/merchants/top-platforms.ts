export const TOP_PLATFORMS = [
  "Flipkart",
  "Amazon",
  "Myntra",
  "Nykaa",
  "Blinkit",
  "Zepto",
  "Swiggy Instamart",
  "BigBasket",
  "JioMart",
  "DMart Ready",
] as const;

export type TopPlatform = (typeof TOP_PLATFORMS)[number];

/**
 * Normalizes platform/merchant strings (e.g. "BlinkIt", "Swiggy", "DMart") to their TOP_PLATFORMS display name.
 */
export function normalizePlatformName(name?: string): string | undefined {
  if (!name) return undefined;
  const lower = name.trim().toLowerCase();

  const aliases: Record<string, string> = {
    blinkit: "Blinkit",
    swiggy: "Swiggy Instamart",
    "swiggy instamart": "Swiggy Instamart",
    dmart: "DMart Ready",
    "dmart ready": "DMart Ready",
    minutes: "Flipkart Minutes",
    "flipkart minutes": "Flipkart Minutes",
  };

  if (aliases[lower]) return aliases[lower];
  return TOP_PLATFORMS.find((p) => p.toLowerCase() === lower);
}

/**
 * Checks whether a given product merchant or platform string belongs to TOP_PLATFORMS.
 */
export function isTopPlatform(merchantOrPlatform?: string): boolean {
  if (!merchantOrPlatform) return false;
  const normalized = normalizePlatformName(merchantOrPlatform);
  if (normalized) {
    return (TOP_PLATFORMS as readonly string[]).includes(normalized);
  }
  const lower = merchantOrPlatform.trim().toLowerCase();
  return TOP_PLATFORMS.some(
    (p) => lower.includes(p.toLowerCase()) || p.toLowerCase().includes(lower)
  );
}
