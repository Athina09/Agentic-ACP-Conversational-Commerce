import type { Product } from "@/lib/domain/product";
import { logger } from "@/lib/infrastructure/logger";
import type { ProductProvider, ProductSearchQuery } from "@/lib/application/shopping/discovery/types";

function serpKey() {
  return (
    process.env.SEARCHAPI_API_KEY?.trim() ||
    process.env.GOOGLE_SERP_API_KEY?.trim() ||
    process.env.SERPAPI_API_KEY?.trim() ||
    ""
  );
}

function cseCredentials() {
  const key = process.env.GOOGLE_CSE_API_KEY?.trim();
  const cx = process.env.GOOGLE_CSE_ID?.trim();
  if (!key || !cx) return null;
  return { key, cx };
}

function hostFromUrl(link: string) {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "Web";
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function parsePrice(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  if (typeof value !== "string") return 0;
  const n = Number(value.replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? Math.round(n) : 0;
}

function mapShoppingItem(item: Record<string, unknown>, index: number, category?: string): Product | null {
  const title = typeof item.title === "string" ? item.title : "";
  if (!title) return null;
  const productId = typeof item.product_id === "string" ? item.product_id : `pos-${index}`;
  const link =
    (typeof item.product_link === "string" && item.product_link) ||
    (typeof item.offers_link === "string" && item.offers_link) ||
    (typeof item.link === "string" && item.link) ||
    "";
  const price = parsePrice(item.extracted_price ?? item.price);
  const image =
    (typeof item.thumbnail === "string" && item.thumbnail) ||
    (typeof item.image === "string" && item.image) ||
    "";
  const seller = typeof item.seller === "string" ? item.seller : hostFromUrl(link);
  const rating = typeof item.rating === "number" ? item.rating : 4.1;
  const reviews = typeof item.reviews === "number" ? item.reviews : typeof item.rating_count === "number" ? item.rating_count : 0;
  return {
    id: `web-${productId}`,
    name: title.slice(0, 140),
    category: category || "shopping",
    price,
    mrp: price,
    occasion_tags: [],
    description: typeof item.delivery === "string" ? item.delivery : title,
    image_url: image,
    stock: price > 0 ? 8 : 0,
    delivery_days: 4,
    rating: Number(Number(rating).toFixed(1)),
    review_count: reviews,
    cod: false,
    ships_from: "India",
    variants: [],
    source: "websearch",
    merchant: seller,
    brand: typeof item.source === "string" ? item.source : undefined,
    deeplink: link || undefined,
    productUrl: link || undefined,
    availability: price > 0 ? "in_stock" : "unknown",
  };
}

function extractSnippetPrice(text: string): number {
  const match = text.match(/(?:₹|rs\.?\s?|inr\s?)\s?([\d,]{3,9})(?:\.\d+)?/i);
  if (!match) return 0;
  const n = Number(match[1].replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
}

function mapOrganicItem(item: Record<string, unknown>, index: number, category?: string): Product | null {
  const title = typeof item.title === "string" ? item.title : "";
  const link = typeof item.link === "string" ? item.link : "";
  if (!title || !link) return null;
  if (!/amazon|flipkart|myntra|ajio|nykaa|meesho|tatacliq|snapdeal|shop|buy|pepperfry|urbanladder|woodenstreet|ikea|wakefit|homelane|nilkamal|godrejinterio|durian|furlenco|rentomojo/i.test(`${link} ${title}`)) {
    return null;
  }
  const snippet = typeof item.snippet === "string" ? item.snippet : "";
  const price = extractSnippetPrice(`${title} ${snippet}`);
  return {
    id: `web-org-${index}-${link.slice(-20)}`,
    name: title.slice(0, 140),
    category: category || "shopping",
    price,
    mrp: price,
    occasion_tags: [],
    description: snippet || title,
    image_url: "",
    stock: price > 0 ? 5 : 0,
    delivery_days: 4,
    rating: 4.0,
    review_count: 0,
    cod: false,
    ships_from: "Web",
    variants: [],
    source: "websearch",
    merchant: hostFromUrl(link),
    deeplink: link,
    productUrl: link,
    availability: price > 0 ? "in_stock" : "unknown",
  };
}

/** Thrown when SearchAPI itself is rate-limiting us (429) or we're inside our own
 * post-429 cooldown window. Callers must not translate this into a hard discovery
 * failure — it just means "skip websearch this round, keep the other providers". */
class RateLimitedError extends Error {
  constructor() {
    super("rate_limited");
    this.name = "RateLimitedError";
  }
}

/** Simple in-process circuit breaker for the SearchAPI/SERP host. One 429 opens a cooldown
 * window instead of retrying (retrying a 429 immediately only makes the rate limit worse);
 * repeated 429s back off exponentially so a sustained outage doesn't keep re-hitting the host. */
const RATE_LIMIT_BASE_MS = 30_000;
const RATE_LIMIT_MAX_MS = 5 * 60_000;
const rateLimitState = { blockedUntil: 0, consecutive429s: 0 };

function rateLimitCooldownRemainingMs(): number {
  return Math.max(0, rateLimitState.blockedUntil - Date.now());
}

function recordRateLimited(host: string): void {
  rateLimitState.consecutive429s += 1;
  const backoff = Math.min(
    RATE_LIMIT_BASE_MS * 2 ** (rateLimitState.consecutive429s - 1),
    RATE_LIMIT_MAX_MS
  );
  rateLimitState.blockedUntil = Date.now() + backoff;
  logger.warn(
    { host, statusCode: 429, cooldownMs: backoff, consecutive429s: rateLimitState.consecutive429s },
    "websearch rate limited — skipping SearchAPI and backing off"
  );
}

function recordRateLimitRecovered(): void {
  rateLimitState.consecutive429s = 0;
  rateLimitState.blockedUntil = 0;
}

async function fetchJsonAttempt(
  url: string,
  timeoutMs: number
): Promise<{ body: Record<string, unknown> | null; networkError: boolean; status?: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (res.status === 429) {
      recordRateLimited(new URL(url).host);
      return { body: null, networkError: false, status: 429 };
    }
    if (!res.ok) {
      logger.warn({ status: res.status, host: new URL(url).host }, "websearch provider failed");
      return { body: null, networkError: false, status: res.status };
    }
    recordRateLimitRecovered();
    return { body: (await res.json()) as Record<string, unknown>, networkError: false, status: res.status };
  } catch (error) {
    logger.warn(
      { error: error instanceof Error ? error.message : String(error), host: new URL(url).host },
      "websearch provider error"
    );
    return { body: null, networkError: true };
  } finally {
    clearTimeout(timer);
  }
}

/** A transient network blip (timeout/DNS/reset) is common on the first attempt — one quick retry
 * recovers most of them instead of falling all the way back to a different, unrelated catalog.
 * A clean non-2xx response (e.g. 401 for a mismatched key, or 429 for rate limiting) is not
 * retried here — retrying a rate-limited call immediately only makes the limit worse. */
async function fetchJson(url: string, timeoutMs: number): Promise<Record<string, unknown> | null> {
  const first = await fetchJsonAttempt(url, timeoutMs);
  if (first.status === 429) throw new RateLimitedError();
  if (first.body || !first.networkError) return first.body;
  await new Promise((resolve) => setTimeout(resolve, 300));
  const second = await fetchJsonAttempt(url, timeoutMs);
  if (second.status === 429) throw new RateLimitedError();
  return second.body;
}

async function searchSearchApi(query: string, category?: string, excludedBrands: string[] = []): Promise<Product[]> {
  const key = serpKey();
  if (!key) return [];

  const normalizedExclusions = excludedBrands.map(b => {
    const t = b.toLowerCase();
    if (/^am[a-z]*z[a-z]*n[a-z]*$/.test(t)) return "amazon";
    if (/^flip[c|k][a-z]*r[a-z]*t$/.test(t)) return "flipkart";
    return b;
  });
  const exclusionString = normalizedExclusions.length > 0 ? " " + normalizedExclusions.map(b => `-${b}`).join(" ") : "";
  const finalQuery = (query + exclusionString).trim();

  async function tryProvider(baseUrl: string) {
    const shoppingUrl = new URL(baseUrl);
    shoppingUrl.searchParams.set("engine", "google_shopping");
    shoppingUrl.searchParams.set("q", finalQuery);
    shoppingUrl.searchParams.set("gl", "in");
    shoppingUrl.searchParams.set("hl", "en");
    shoppingUrl.searchParams.set("api_key", key);

    const body = await fetchJson(shoppingUrl.toString(), 8000);
    // If it failed (e.g. 401), short-circuit so we can try the other provider
    if (!body) return null;

    const shopping = Array.isArray(body?.shopping_results) ? body.shopping_results : [];
    const products = shopping
      .map((item, index) => mapShoppingItem(asRecord(item) ?? {}, index, category))
      .filter((product): product is Product => product != null && product.price > 0);

    if (products.length >= 8) return products;

    const organicUrl = new URL(baseUrl);
    organicUrl.searchParams.set("engine", "google");
    organicUrl.searchParams.set("q", `${finalQuery} buy India`);
    organicUrl.searchParams.set("gl", "in");
    organicUrl.searchParams.set("hl", "en");
    organicUrl.searchParams.set("api_key", key);
    const organicBody = await fetchJson(organicUrl.toString(), 6000);
    const organic = Array.isArray(organicBody?.organic_results) ? organicBody.organic_results : [];
    const extra = organic
      .map((item, index) => mapOrganicItem(asRecord(item) ?? {}, index, category))
      .filter((product): product is Product => Boolean(product));
    
    return [...products, ...extra];
  }

  // A serpapi.com key is a 64-char hex string; searchapi.io keys are shorter. Only hit the host
  // that matches — the other one rejects the key with a guaranteed 401, wasting a round trip.
  const isSerpApi = !!process.env.SERPAPI_API_KEY?.trim() || key.length === 64;
  const primaryUrl = isSerpApi ? "https://serpapi.com/search.json" : "https://www.searchapi.io/api/v1/search";

  return (await tryProvider(primaryUrl)) ?? [];
}

async function searchCse(query: string, category?: string): Promise<Product[]> {
  const creds = cseCredentials();
  if (!creds) return [];
  const url = new URL("https://www.googleapis.com/customsearch/v1");
  url.searchParams.set("key", creds.key);
  url.searchParams.set("cx", creds.cx);
  url.searchParams.set("q", `${query} buy India price`);
  url.searchParams.set("num", "8");
  const body = await fetchJson(url.toString(), 6000);
  const items = Array.isArray(body?.items) ? body.items : [];
  return items
    .map((item, index) => {
      const record = asRecord(item) ?? {};
      return mapOrganicItem(
        {
          title: record.title,
          link: record.link,
          snippet: record.snippet,
        },
        index,
        category
      );
    })
    .filter((product): product is Product => Boolean(product));
}

/** Google Shopping via SearchAPI.io (SERP). Optional CSE fallback. No HTML scraping. */
export const webSearchProvider: ProductProvider = {
  id: "websearch",
  timeoutMs: 10_000,
  enabled: () => Boolean(serpKey() || cseCredentials()),
  async search(input: ProductSearchQuery) {
    const base = input.query.trim();
    if (!base) return [];
    if (serpKey() && rateLimitCooldownRemainingMs() > 0) {
      logger.warn(
        { remainingMs: rateLimitCooldownRemainingMs() },
        "websearch skipped — SearchAPI still in rate-limit cooldown"
      );
      throw new RateLimitedError();
    }
    const merchant = input.constraints.preferredMerchant?.trim();
    const query = merchant && !base.toLowerCase().includes(merchant.toLowerCase()) ? `${base} ${merchant}` : base;
    if (serpKey()) {
      const fromSerp = await searchSearchApi(query, input.constraints.category, input.constraints.excludedBrands);
      if (fromSerp.length > 0) return fromSerp;
    }
    return searchCse(query, input.constraints.category);
  },
};
