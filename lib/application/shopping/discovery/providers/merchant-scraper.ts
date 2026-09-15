import type { Product } from "@/lib/domain/product";
import { logger } from "@/lib/infrastructure/logger";
import { ttlGet, ttlSet } from "@/lib/infrastructure/cache/ttl";
import type { ProductProvider, ProductSearchQuery } from "@/lib/application/shopping/discovery/types";

/**
 * Bridges to services/merchant-scraper (Playwright + JSON-LD extraction) — a
 * Python service, not reachable via plain fetch()-based scraping like
 * providers/scrape.ts, because the merchant sites it targets inject their
 * Product structured data client-side (see that service's README). It only
 * has verified sources for two categories today:
 *   mens_clothing -> Bonkers Corner, shoes -> Neeman's
 * Every other category 503s upstream, so `mapCategory` below skips the round
 * trip entirely rather than paying a guaranteed-empty request per search.
 *
 * Disabled unless MERCHANT_SCRAPER_URL is set — the service isn't running by
 * default (see services/merchant-scraper/README.md to start it locally).
 */

function baseUrl(): string | null {
  const url = process.env.MERCHANT_SCRAPER_URL?.trim();
  return url ? url.replace(/\/+$/, "") : null;
}

export function merchantScraperConfigured(): boolean {
  return baseUrl() !== null;
}

// The shared taxonomy's clothing regex (lib/domain/taxonomy.ts) doesn't cover every
// menswear noun (e.g. "joggers" leaves constraints.category undefined) — checked here
// too instead of trusting `category` alone, since this provider only needs to be right
// about its own two categories, not the whole taxonomy.
const MENSWEAR_WORDS =
  /\b(shirts?|tees?|t-shirts?|jeans?|trousers?|chinos?|joggers?|hoodies?|sweatshirts?|track ?pants?|polos?|clothing|apparel)\b/i;
const NON_CLOTHING_CATEGORIES = new Set([
  "footwear",
  "electronics",
  "home",
  "grocery",
  "beauty",
  "jewellery",
  "media",
  "ethnic",
]);

/** Only categories services/merchant-scraper/app.py's SOURCES actually has entries for. */
function mapCategory(query: ProductSearchQuery): "mens_clothing" | "shoes" | null {
  const category = query.constraints.category;
  if (category === "footwear") return "shoes";
  if (query.constraints.audience !== "men") return null;
  if (category && NON_CLOTHING_CATEGORIES.has(category)) return null;
  const text = `${query.query} ${query.constraints.rawUtterance}`;
  if (category === "clothing" || category === "outerwear" || category === "accessories" || MENSWEAR_WORDS.test(text)) {
    return "mens_clothing";
  }
  return null;
}

type ScrapedProduct = {
  id?: string;
  title?: string;
  price?: string | number;
  currency?: string;
  image_url?: string | null;
  buy_url?: string;
  in_stock?: boolean;
  source?: string;
};

function mapProduct(raw: ScrapedProduct, category: string): Product | null {
  const title = raw.title?.trim();
  const buyUrl = raw.buy_url?.trim();
  const price = Number(raw.price);
  if (!title || !buyUrl || !Number.isFinite(price) || price <= 0) return null;
  const merchant = raw.source?.trim() || "Merchant";
  return {
    id: `scraper-${raw.id ?? buyUrl}`,
    name: title,
    category,
    price,
    mrp: price,
    occasion_tags: [category, merchant],
    description: title,
    image_url: raw.image_url ?? "",
    stock: raw.in_stock === false ? 0 : 1,
    delivery_days: 4,
    rating: 0,
    review_count: 0,
    cod: false,
    ships_from: merchant,
    merchant,
    variants: [],
    // Reuses the "scrape" source label: like providers/scrape.ts's direct
    // listings, there's no checkout integration for these, just a merchant
    // buy_url — the UI already renders "View at store" for that source.
    source: "scrape",
    deeplink: buyUrl,
    productUrl: buyUrl,
    attributes: { retrieval: "Direct merchant listing (JSON-LD scrape)" },
  };
}

const TIMEOUT_MS = 12_000;
// The scraped sources are fixed collection pages (no {query} placeholder — see
// app.py's SOURCES), so every query text for the same category returns the same
// products. Guided search fires up to 5 query variants in parallel per category;
// without coalescing, all 5 hit the Python service at once and queue behind its
// per-merchant-host lock (one scrape + a mandatory 2s pause between requests),
// so most of them exceed TIMEOUT_MS and only the lucky first one ever returns.
// Coalescing by category alone (ignoring query text) turns that into one real
// call, and the short cache keeps a burst of near-simultaneous searches cheap.
const CACHE_TTL_MS = 60_000;
const CACHE_PREFIX = "merchant-scraper-v1";
const inflight = new Map<string, Promise<Product[]>>();

export const merchantScraperProvider: ProductProvider = {
  id: "merchant_scraper",
  timeoutMs: TIMEOUT_MS,
  enabled: () => merchantScraperConfigured(),
  async search(query: ProductSearchQuery): Promise<Product[]> {
    const category = mapCategory(query);
    if (!category) return [];
    const url = baseUrl();
    if (!url) return [];

    const cacheKey = `${CACHE_PREFIX}:${category}`;
    const cached = ttlGet<Product[]>(cacheKey);
    if (cached) return cached;
    const pending = inflight.get(category);
    if (pending) return pending;

    const run = (async () => {
      const params = new URLSearchParams({
        category,
        query: category, // ignored upstream (fixed collection page); kept for logging only
        limit: "20",
      });
      try {
        const response = await fetch(`${url}/search?${params.toString()}`, {
          signal: AbortSignal.timeout(TIMEOUT_MS),
          headers: { Accept: "application/json" },
        });
        if (response.status === 503) return []; // category has no verified source upstream
        if (!response.ok) throw new Error(`merchant-scraper HTTP ${response.status}`);
        const payload = (await response.json()) as { products?: ScrapedProduct[] };
        const products = Array.isArray(payload.products) ? payload.products : [];
        const mapped = products
          .map((raw) => mapProduct(raw, category === "shoes" ? "footwear" : "clothing"))
          .filter((p): p is Product => p !== null);
        ttlSet(cacheKey, mapped, CACHE_TTL_MS);
        return mapped;
      } catch (error) {
        const message = error instanceof Error ? error.message : "failed";
        logger.warn({ provider: "merchant_scraper", category, error: message }, "merchant scraper provider failed");
        throw error;
      }
    })().finally(() => inflight.delete(category));
    inflight.set(category, run);
    return run;
  },
};
