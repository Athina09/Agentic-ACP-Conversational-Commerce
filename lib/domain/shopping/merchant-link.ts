import type { Product } from "@/lib/domain/product";

/** Build a direct listing URL from Quick Commerce platform + SKU when API omits deeplink. */
export function quickCommerceListingUrl(platform: string, sku: string, name?: string): string | null {
  const id = sku.trim();
  if (!id) return null;
  const p = platform.trim();

  if (p === "Amazon") {
    return `https://www.amazon.in/dp/${encodeURIComponent(id)}`;
  }
  if (p === "Flipkart" || p === "Minutes") {
    // The aggregator's SKU rarely matches Flipkart's own pid, so a guessed
    // /p/-?pid= link often 404s. Search-by-name always resolves to a live page.
    const query = name?.trim();
    if (query) return `https://www.flipkart.com/search?q=${encodeURIComponent(query)}`;
    return `https://www.flipkart.com/p/-?pid=${encodeURIComponent(id)}`;
  }
  return null;
}

function listingFromProductId(product: Product): string | null {
  const match = product.id.match(/^qc-([^-]+)-(.+)$/);
  if (!match) return null;
  return quickCommerceListingUrl(match[1], match[2], product.name);
}

/** Direct store product page — never a search page when we know the listing id. */
export function merchantVisitUrl(product: Product): string {
  if (product.deeplink?.trim()) return product.deeplink.trim();

  const fromId = listingFromProductId(product);
  if (fromId) return fromId;

  const q = encodeURIComponent(product.name);
  const merchant = (product.merchant || product.ships_from || "").toLowerCase();

  if (/amazon/.test(merchant)) return `https://www.amazon.in/s?k=${q}`;
  if (/flipkart|minutes/.test(merchant)) return `https://www.flipkart.com/search?q=${q}`;
  if (/myntra/.test(merchant)) return `https://www.myntra.com/${q.replace(/%20/g, "-")}`;
  if (/nykaa/.test(merchant)) return `https://www.nykaa.com/search/result/?q=${q}`;
  if (/zepto/.test(merchant)) return `https://www.zeptonow.com/search?query=${q}`;
  if (/blinkit|blink/.test(merchant)) return `https://blinkit.com/s/?q=${q}`;
  if (/swiggy|instamart/.test(merchant)) return `https://www.swiggy.com/instamart/search?custom_query=${q}`;
  if (/bigbasket/.test(merchant)) return `https://www.bigbasket.com/ps/?q=${q}`;
  if (/jiomart/.test(merchant)) return `https://www.jiomart.com/search/${q}`;
  if (/dmart/.test(merchant)) return `https://www.dmart.in/search?q=${q}`;
  if (/bata/.test(merchant)) return `https://www.bata.in/search?q=${q}`;

  return `https://www.google.com/search?q=${encodeURIComponent(
    `${product.name} ${product.merchant || "buy online India"}`
  )}`;
}
