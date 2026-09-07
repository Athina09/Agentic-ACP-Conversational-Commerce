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

/**
 * Storefront domains for merchants a shopper can ask for by name. Used to run a
 * `site:`-scoped web search so an explicit "from Pepperfry" actually surfaces
 * that store's listings — most furniture/marketplace sites barely appear in the
 * Google Shopping feed, only in organic results.
 */
const MERCHANT_DOMAINS: Record<string, string> = {
  amazon: "amazon.in",
  flipkart: "flipkart.com",
  myntra: "myntra.com",
  ajio: "ajio.com",
  nykaa: "nykaa.com",
  meesho: "meesho.com",
  tatacliq: "tatacliq.com",
  "tata cliq": "tatacliq.com",
  snapdeal: "snapdeal.com",
  croma: "croma.com",
  "reliance digital": "reliancedigital.in",
  "vijay sales": "vijaysales.com",
  pepperfry: "pepperfry.com",
  "urban ladder": "urbanladder.com",
  urbanladder: "urbanladder.com",
  woodenstreet: "woodenstreet.com",
  "wooden street": "woodenstreet.com",
  wakefit: "wakefit.co",
  homelane: "homelane.com",
  nilkamal: "nilkamalfurniture.com",
  "godrej interio": "godrejinterio.com",
  godrejinterio: "godrejinterio.com",
  durian: "durian.in",
  furlenco: "furlenco.com",
  rentomojo: "rentomojo.com",
  ikea: "ikea.com",
};

function merchantDomain(name: string | undefined | null): string | null {
  if (!name) return null;
  const key = name.trim().toLowerCase();
  // The shopper may have typed the domain itself ("vintageclosetofkamali.com").
  if (/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(key)) return key.replace(/^www\./, "");
  return MERCHANT_DOMAINS[key] ?? MERCHANT_DOMAINS[key.replace(/\s+/g, "")] ?? null;
}

function storeSlug(name: string): string {
  return name.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "");
}

/** Best-guess storefront domains for a store we don't have on file (most Indian
 * boutiques are `<name>.com` / `.in`, many on Shopify at `<name>.myshopify.com`). */
function guessedDomains(name: string): string[] {
  const slug = storeSlug(name);
  if (slug.length < 3) return [];
  return [`${slug}.com`, `${slug}.in`, `${slug}.co.in`];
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
  // SearchAPI.io fills `seller`; SerpApi.com leaves it null and puts the store name
  // in `source` ("Amazon.in", "PUMA India", …). Fall back to that before the URL host
  // so the merchant-trust / preference ranking has a real store to score, not
  // "google.com" from a Google Shopping redirect link.
  const seller =
    (typeof item.seller === "string" && item.seller.trim()) ||
    (typeof item.source === "string" && item.source.trim()) ||
    hostFromUrl(link);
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
    // `item.source` is the *store*, not the product's brand — leaving brand unset lets
    // the downstream binder infer it from the title instead of polluting brand-preference
    // matching with a retailer name.
    brand: undefined,
    deeplink: link || undefined,
    productUrl: link || undefined,
    availability: price > 0 ? "in_stock" : "unknown",
  };
}

/**
 * Pull a genuine item price out of a search snippet.
 *
 * The hard part is NOT matching budget phrasing — "sofa sets under ₹50,000",
 * "starting at ₹9,999", "up to 60% off" are not the product's price. We strip
 * those first, then take the lowest clean "₹X" that's left (a "₹X – ₹Y" range
 * becomes its from-price).
 */
export function extractSnippetPrice(text: string): number {
  const cleaned = text
    // "under / below / upto / from / starting at / above ₹X"
    .replace(
      /\b(?:under|below|upto|up to|from|starting(?:\s+(?:at|from))?|above|over|less than|min\.?|max\.?|budget)\b[^₹]{0,16}?(?:₹|rs\.?|inr)\s?[\d,]{3,9}/gi,
      " "
    )
    // "60% off", "Save ₹2,000" style
    .replace(/\b(?:save|flat|extra)\b[^₹]{0,10}?(?:₹|rs\.?|inr)\s?[\d,]{2,9}/gi, " ")
    .replace(/\d{1,3}\s?%/g, " ");
  const nums = [...cleaned.matchAll(/(?:₹|rs\.?\s?|inr\s?)\s?([\d,]{3,9})(?:\.\d{2})?\b/gi)]
    .map((m) => Number(m[1].replace(/,/g, "")))
    .filter((n) => Number.isFinite(n) && n >= 100 && n <= 5_000_000);
  return nums.length ? Math.round(Math.min(...nums)) : 0;
}

function firstString(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

/** A product image an organic result carries — never a favicon/logo (those are
 * not the item), and skip obvious site OG banners. */
function organicThumbnail(item: Record<string, unknown>): string {
  const pagemap = asRecord(item.pagemap);
  const arr = (key: string) =>
    pagemap && Array.isArray(pagemap[key]) ? asRecord((pagemap[key] as unknown[])[0]) : null;
  const candidate =
    firstString(item.thumbnail, item.thumbnail_url, item.image, item.serpapi_thumbnail) ||
    firstString(arr("product")?.image, arr("offer")?.image, arr("imageobject")?.url, arr("imageobject")?.contenturl) ||
    firstString(arr("cse_image")?.src, arr("cse_thumbnail")?.src) ||
    firstString(arr("metatags")?.["og:image"], arr("metatags")?.["og:image:secure_url"], arr("metatags")?.["twitter:image"], arr("metatags")?.["twitter:image:src"]);
  if (!candidate) return "";
  // Site logos / sprite banners are not the product.
  if (/\b(logo|sprite|favicon|placeholder|default[-_]?(image|og))\b/i.test(candidate)) return "";
  return candidate;
}

/** Hosts that are never a storefront — news, social, forums, spec/price-compare, deal trackers, blogs. */
const NON_SHOP_HOST =
  /(^|\.)(reddit|quora|youtube|youtu\.be|facebook|instagram|twitter|x|threads|pinterest|tiktok|wikipedia|wikimedia|fandom|medium|blogspot|wordpress|substack|tumblr|linkedin|glassdoor|indeed|news18|ndtv|indiatimes|timesofindia|hindustantimes|thehindu|livemint|business-standard|financialexpress|moneycontrol|economictimes|gadgets360|91mobiles|smartprix|mysmartprice|pricebaba|pricee|pricehistory|buyhatke|desidime|grabon|coupondunia|gsmarena|cashify|techradar|tomsguide|theverge|digit\.in|beebom|androidauthority|xda-developers|justdial|sulekha)\./i;

/** A clearly editorial / help path — not a place you buy something. Deliberately
 * narrow: `/shop/`, `/store/`, `/collections/`, `/category/` etc. are NOT here
 * because D2C and regional stores put real product pages under them. */
const NON_PRODUCT_PATH =
  /\/(blog|blogs|news|articles?|guides?|stories|story|press|about|about-us|contact|help|support|faq|careers|policy|policies|terms|privacy|account|cart|wishlist|login)(\/|$|\?)/i;

/** Classic marketplace product-page path prefixes. */
const PRODUCT_PATH =
  /\/(product|products|dp|gp\/product|\bp\b|pd|pdp|item|items|proddetail|buy|pr|prod)(\/|-|\d|\?|$)/i;

/** A "this is one specific product" URL slug — a segment with a few hyphenated
 * words (e.g. `/black-cotton-handloom-banarasi-saree`), how most custom / Shopify
 * / WooCommerce / Magento stores name a single product page. Category pages are
 * usually short single words (`/sarees`, `/shop/sofa-sets`). */
const PRODUCT_SLUG = /\/[a-z0-9]+(?:-[a-z0-9]+){2,}(?:\.html?|\/)?(?:$|\?|#)/i;

/** Titles that betray a round-up / spec / news / deal-tracker page even on a store's own domain. */
const LISTICLE_TITLE =
  /\b(price in india|prices? in india|price history|best prices?|lowest price|online at best|full specifications?|specs?\b|review\b|hands[-\s]?on|\bvs\b|comparison|which one|launch date|release date|expected price|rumou?rs?|leak|first look|everything you need|top \d+|best \d+)\b/i;

/**
 * A "best / top … 2026" style round-up headline — no number needed ("Best
 * Refurbished Laptops for Coding in India 2026", "Top MacBooks for Students").
 * These slip past LISTICLE_TITLE and their long hyphenated blog slugs slip past
 * the category-URL test, so they end up as fake "products" with no image.
 */
const ROUNDUP_TITLE =
  /\b(?:best|top|cheapest|greatest|ultimate|recommended)\b[^.]*\b(?:laptops?|phones?|smartphones?|macbooks?|tablets?|headphones?|earbuds?|tv|tvs|watches?|cameras?|printers?|sarees?|shoes?|options?|picks?|deals?|models?|brands?|buys?)\b[^.]*\b(?:in india|for|under|20\d{2}|this year|right now|to buy|money)\b/i;

/** Titles for a store's category/listing page ("Buy Sarees Online", "Shop all sofas"). */
const CATEGORY_TITLE =
  /^(buy|shop|explore)\s+[a-z' -]+\s+(online|collection|range|store)\b|\b(shop all|view all|our collection|category)\b/i;

/** A price sitting in the result's structured data (SERP fills `pagemap.offer`/`product`). */
function pagemapPrice(item: Record<string, unknown>): number {
  const pagemap = asRecord(item.pagemap);
  if (!pagemap) return 0;
  for (const key of ["offer", "product", "aggregateoffer"]) {
    const row = Array.isArray(pagemap[key]) ? asRecord((pagemap[key] as unknown[])[0]) : null;
    const raw = firstString(row?.price, row?.lowprice, row?.highprice);
    const n = Number(String(raw).replace(/[^\d.]/g, ""));
    if (Number.isFinite(n) && n >= 100) return Math.round(n);
  }
  return 0;
}

type OrganicOptions = {
  /** Set when the search was already `site:`-scoped — every hit is from this store, so
   * relax the "is this a real product page" test and label the merchant cleanly. */
  forcedMerchant?: string;
};

function mapOrganicItem(
  item: Record<string, unknown>,
  index: number,
  category?: string,
  opts: OrganicOptions = {}
): Product | null {
  const title = typeof item.title === "string" ? item.title : "";
  const link = typeof item.link === "string" ? item.link : "";
  if (!title || !link) return null;
  const snippet = typeof item.snippet === "string" ? item.snippet : "";
  const price = extractSnippetPrice(`${title} ${snippet}`) || pagemapPrice(item);
  const host = hostFromUrl(link);

  // Keep an organic hit only when it looks like a real, buyable product page —
  // but cast wide enough to catch D2C / regional / brand-owned stores, not just
  // the marketplace URL shapes:
  //  - forcedMerchant (a `site:` store search): just needs a real price;
  //  - otherwise: not a news/social/spec host, not an editorial/help URL, not a
  //    round-up or "shop all" title, has a price, AND the URL reads like one
  //    product (a marketplace product path, or a hyphenated product slug).
  // A round-up / category / spec headline is never a buyable product — reject it
  // even on a store's own domain (their blog runs "Best … 2026" posts too).
  if (LISTICLE_TITLE.test(title) || ROUNDUP_TITLE.test(title) || CATEGORY_TITLE.test(title.trim())) {
    return null;
  }
  // An editorial blog slug (`/best-refurbished-laptops-for-coding-in-india-2026`)
  // matches PRODUCT_SLUG's "a few hyphenated words" shape but is not a product page.
  const editorialSlug =
    /\/(?:best|top|cheapest|guide|guides|buying-guide|vs|compare|comparison)[-/]/i.test(link) ||
    /-(?:in-india|guide|review|20\d{2})(?:[-/.]|$)/i.test(link) ||
    (link.split("/").pop() ?? "").split("-").length > 7;

  if (opts.forcedMerchant) {
    if (price <= 0) return null;
    if (editorialSlug) return null;
  } else {
    if (NON_SHOP_HOST.test(host) || /^blogs?\./i.test(host) || NON_PRODUCT_PATH.test(link)) return null;
    if (price <= 0) return null;
    if (editorialSlug) return null;
    if (!PRODUCT_PATH.test(link) && !PRODUCT_SLUG.test(link)) return null;
  }

  const image = organicThumbnail(item);
  return {
    id: `web-org-${index}-${link.slice(-20)}`,
    name: title.slice(0, 140),
    category: category || "shopping",
    price,
    mrp: price,
    occasion_tags: [],
    description: snippet || title,
    image_url: image,
    stock: price > 0 ? 5 : 0,
    delivery_days: 4,
    rating: 4.0,
    review_count: 0,
    cod: false,
    ships_from: opts.forcedMerchant ?? "Web",
    variants: [],
    source: "websearch",
    merchant: opts.forcedMerchant ?? host,
    deeplink: link,
    productUrl: link,
    availability: price > 0 ? "in_stock" : "unknown",
  };
}

type RateLimitReason = "rate_limited" | "quota_exhausted";

/** Thrown when SearchAPI itself is rate-limiting us (429) or we're inside our own
 * post-429 cooldown window. Callers must not translate this into a hard discovery
 * failure — it just means "skip websearch this round, keep the other providers".
 * `reason` separates a short-term rate limit from a spent monthly quota. */
class RateLimitedError extends Error {
  reason: RateLimitReason;
  constructor(reason: RateLimitReason = "rate_limited") {
    super(reason);
    this.name = "RateLimitedError";
    this.reason = reason;
  }
}

/** Simple in-process circuit breaker for the SearchAPI/SERP host. One 429 opens a cooldown
 * window instead of retrying (retrying a 429 immediately only makes the rate limit worse);
 * repeated 429s back off exponentially so a sustained outage doesn't keep re-hitting the host. */
const RATE_LIMIT_BASE_MS = 30_000;
const RATE_LIMIT_MAX_MS = 5 * 60_000;
// A monthly-quota 429 ("you have used all of your searches") won't clear for hours or
// days — retrying every few minutes is pure waste. Park SERP for an hour instead; a
// swapped-in key still recovers immediately on the next successful call.
const QUOTA_EXHAUSTED_COOLDOWN_MS = 60 * 60_000;
const rateLimitState = { blockedUntil: 0, consecutive429s: 0, reason: "rate_limited" as RateLimitReason };

function rateLimitCooldownRemainingMs(): number {
  return Math.max(0, rateLimitState.blockedUntil - Date.now());
}

/** SearchAPI.io and SerpApi both answer 429 for a short-term rate limit *and* for a
 * spent monthly plan. Only the response body tells them apart. */
function is429QuotaExhausted(bodyText: string): boolean {
  return /used all of (your|the) searches|upgrade your plan|monthly (quota|limit)|run out of searches|quota exceeded/i.test(
    bodyText
  );
}

function recordRateLimited(host: string, reason: RateLimitReason): void {
  rateLimitState.consecutive429s += 1;
  rateLimitState.reason = reason;
  if (reason === "quota_exhausted") {
    rateLimitState.blockedUntil = Date.now() + QUOTA_EXHAUSTED_COOLDOWN_MS;
    logger.warn(
      { host, statusCode: 429, cooldownMs: QUOTA_EXHAUSTED_COOLDOWN_MS },
      "websearch SERP monthly quota spent — parking SERP for an hour; other providers continue"
    );
    return;
  }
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
  rateLimitState.reason = "rate_limited";
}

/** The circuit breaker only tracks the SERP host. A clean response from the Google CSE
 * fallback (googleapis.com) must not clear a SERP cooldown — otherwise the very next
 * request hits the still-dead SERP key again and re-trips it. */
function isSerpHost(host: string): boolean {
  return /(^|\.)searchapi\.io$/.test(host) || /(^|\.)serpapi\.com$/.test(host);
}

async function fetchJsonAttempt(
  url: string,
  timeoutMs: number
): Promise<{ body: Record<string, unknown> | null; networkError: boolean; status?: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    const host = new URL(url).host;
    if (res.status === 429) {
      const text = await res.text().catch(() => "");
      if (isSerpHost(host)) {
        recordRateLimited(host, is429QuotaExhausted(text) ? "quota_exhausted" : "rate_limited");
      }
      return { body: null, networkError: false, status: 429 };
    }
    if (!res.ok) {
      logger.warn({ status: res.status, host }, "websearch provider failed");
      return { body: null, networkError: false, status: res.status };
    }
    if (isSerpHost(host)) recordRateLimitRecovered();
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
  if (first.status === 429) throw new RateLimitedError(rateLimitState.reason);
  if (first.body || !first.networkError) return first.body;
  await new Promise((resolve) => setTimeout(resolve, 300));
  const second = await fetchJsonAttempt(url, timeoutMs);
  if (second.status === 429) throw new RateLimitedError(rateLimitState.reason);
  return second.body;
}

async function searchSearchApi(
  query: string,
  category?: string,
  excludedBrands: string[] = [],
  preferredMerchant?: string
): Promise<Product[]> {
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

  const wantMerchant = preferredMerchant?.trim() || "";
  const wantDomain = merchantDomain(wantMerchant);
  const wantSlug = wantMerchant ? storeSlug(wantMerchant) : "";

  /**
   * When the shopper named a store, hunt for that store specifically — its
   * listings rarely reach the Google Shopping feed.
   *  - known domain  → `… site:<domain>`
   *  - unknown store → `… site:<guessed domain>` OR'd together, plus a quoted
   *    `"<store name>"` pass; a hit only counts as "from that store" when the
   *    result host or title actually carries the store's name.
   */
  async function siteScoped(baseUrl: string): Promise<Product[]> {
    if (!wantMerchant) return [];
    const domains = wantDomain ? [wantDomain] : guessedDomains(wantMerchant);
    const siteClause = domains.length ? domains.map((d) => `site:${d}`).join(" OR ") : "";
    const q = siteClause ? `${finalQuery} (${siteClause})` : `${finalQuery} "${wantMerchant}"`;
    const url = new URL(baseUrl);
    url.searchParams.set("engine", "google");
    url.searchParams.set("q", q);
    url.searchParams.set("gl", "in");
    url.searchParams.set("hl", "en");
    url.searchParams.set("num", "20");
    url.searchParams.set("api_key", key);
    const body = await fetchJson(url.toString(), 6000).catch(() => null);
    const rows = Array.isArray(body?.organic_results) ? body.organic_results : [];
    return rows
      .map((item, index) => {
        const rec = asRecord(item) ?? {};
        const link = typeof rec.link === "string" ? rec.link : "";
        const title = typeof rec.title === "string" ? rec.title : "";
        const fromStore =
          Boolean(wantDomain) ||
          storeSlug(`${hostFromUrl(link)} ${title}`).includes(wantSlug);
        // Only treat it as the named store's listing when we're confident; otherwise
        // let it through the normal open-web gate (it may still be a fine result).
        return mapOrganicItem(rec, index, category, fromStore ? { forcedMerchant: wantMerchant } : {});
      })
      .filter((product): product is Product => product != null && product.price > 0);
  }

  /** Open-web organic pass — surfaces stores that never reach the Google Shopping
   * feed (regional retailers, D2C / brand-owned sites). Amazon & Flipkart are
   * excluded here on purpose: they already dominate the Shopping feed, so this
   * pass is pure diversity. Failures are swallowed — the un-caught shopping call
   * still drives the rate-limit breaker. */
  async function openWeb(baseUrl: string): Promise<Product[]> {
    const url = new URL(baseUrl);
    url.searchParams.set("engine", "google");
    url.searchParams.set(
      "q",
      `${finalQuery} buy online India price -site:amazon.in -site:amazon.com -site:flipkart.com`
    );
    url.searchParams.set("gl", "in");
    url.searchParams.set("hl", "en");
    url.searchParams.set("num", "20");
    url.searchParams.set("api_key", key);
    const body = await fetchJson(url.toString(), 6000).catch(() => null);
    const rows = Array.isArray(body?.organic_results) ? body.organic_results : [];
    return rows
      .map((item, index) => mapOrganicItem(asRecord(item) ?? {}, index, category))
      .filter((product): product is Product => Boolean(product));
  }

  async function tryProvider(baseUrl: string) {
    const shoppingUrl = new URL(baseUrl);
    shoppingUrl.searchParams.set("engine", "google_shopping");
    shoppingUrl.searchParams.set("q", finalQuery);
    shoppingUrl.searchParams.set("gl", "in");
    shoppingUrl.searchParams.set("hl", "en");
    shoppingUrl.searchParams.set("api_key", key);

    const [body, siteHits, openWebHits] = await Promise.all([
      fetchJson(shoppingUrl.toString(), 8000),
      siteScoped(baseUrl),
      openWeb(baseUrl),
    ]);
    // If shopping failed (e.g. 401) but the organic passes found something, use it
    // rather than reporting a dead provider.
    if (!body) {
      const web = [...siteHits, ...openWebHits];
      return web.length > 0 ? web : null;
    }

    const shopping = Array.isArray(body?.shopping_results) ? body.shopping_results : [];
    const products = shopping
      .map((item, index) => mapShoppingItem(asRecord(item) ?? {}, index, category))
      .filter((product): product is Product => product != null && product.price > 0);

    // A store the shopper named leads; then the Shopping feed; then the open web.
    return [...siteHits, ...products, ...openWebHits];
  }

  // A serpapi.com key is a 64-char hex string; searchapi.io keys are shorter. Only hit the host
  // that matches — the other one rejects the key with a guaranteed 401, wasting a round trip.
  const isSerpApi = !!process.env.SERPAPI_API_KEY?.trim() || key.length === 64;
  const primaryUrl = isSerpApi ? "https://serpapi.com/search.json" : "https://www.searchapi.io/api/v1/search";

  return (await tryProvider(primaryUrl)) ?? [];
}

async function searchCse(
  query: string,
  category?: string,
  preferredMerchant?: string
): Promise<Product[]> {
  const creds = cseCredentials();
  if (!creds) return [];
  const wantMerchant = preferredMerchant?.trim() || "";
  const wantDomain = merchantDomain(wantMerchant);
  const wantSlug = wantMerchant ? storeSlug(wantMerchant) : "";

  async function run(q: string, storeScoped = false): Promise<Product[]> {
    const url = new URL("https://www.googleapis.com/customsearch/v1");
    url.searchParams.set("key", creds!.key);
    url.searchParams.set("cx", creds!.cx);
    url.searchParams.set("q", q);
    url.searchParams.set("num", "10");
    const body = await fetchJson(url.toString(), 6000).catch(() => null);
    const items = Array.isArray(body?.items) ? body.items : [];
    return items
      .map((item, index) => {
        const record = asRecord(item) ?? {};
        const link = typeof record.link === "string" ? record.link : "";
        const title = typeof record.title === "string" ? record.title : "";
        const fromStore =
          storeScoped &&
          (Boolean(wantDomain) || storeSlug(`${hostFromUrl(link)} ${title}`).includes(wantSlug));
        return mapOrganicItem(record, index, category, fromStore ? { forcedMerchant: wantMerchant } : {});
      })
      .filter((product): product is Product => Boolean(product) && (product as Product).price > 0);
  }

  const storeQuery = wantMerchant
    ? wantDomain
      ? `${query} site:${wantDomain}`
      : guessedDomains(wantMerchant).length
        ? `${query} (${guessedDomains(wantMerchant).map((d) => `site:${d}`).join(" OR ")})`
        : `${query} "${wantMerchant}"`
    : "";

  const [generic, siteHits] = await Promise.all([
    // No SERP shopping feed on the CSE path, so keep the giants in here.
    run(`${query} buy India price`),
    storeQuery ? run(storeQuery, true) : Promise.resolve([]),
  ]);
  return [...siteHits, ...generic];
}

/** Google Shopping via SearchAPI.io (SERP). Optional CSE fallback. No HTML scraping. */
export const webSearchProvider: ProductProvider = {
  id: "websearch",
  timeoutMs: 12_000,
  enabled: () => Boolean(serpKey() || cseCredentials()),
  async search(input: ProductSearchQuery) {
    const base = input.query.trim();
    if (!base) return [];
    const merchant = input.constraints.preferredMerchant?.trim();
    const query = merchant && !base.toLowerCase().includes(merchant.toLowerCase()) ? `${base} ${merchant}` : base;
    const hasCse = Boolean(cseCredentials());

    const serpInCooldown = serpKey() && rateLimitCooldownRemainingMs() > 0;
    if (serpInCooldown) {
      logger.warn(
        { remainingMs: rateLimitCooldownRemainingMs(), reason: rateLimitState.reason, cseFallback: hasCse },
        "websearch skipped — SearchAPI in cooldown; using Google CSE fallback if configured"
      );
      // Nothing else to try — surface the handled soft-failure so the aggregator
      // keeps the other providers and doesn't log this as an unexpected error.
      if (!hasCse) throw new RateLimitedError(rateLimitState.reason);
    } else if (serpKey()) {
      try {
        const fromSerp = await searchSearchApi(
          query,
          input.constraints.category,
          input.constraints.excludedBrands,
          merchant
        );
        if (fromSerp.length > 0) return backfillOgImages(fromSerp);
      } catch (error) {
        if (!(error instanceof RateLimitedError)) throw error;
        // SERP rate-limited or out of monthly quota: fall through to CSE when we
        // have it, otherwise let the aggregator treat this as a handled skip.
        if (!hasCse) throw error;
        logger.warn(
          { reason: error.reason },
          "websearch SERP unavailable — falling back to Google CSE"
        );
      }
    }

    return backfillOgImages(await searchCse(query, input.constraints.category, merchant));
  },
};

const OG_IMAGE_RE =
  /<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]+content=["']([^"']+)["']/i;
const OG_IMAGE_RE_REV =
  /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i;
const LD_IMAGE_RE = /"image"\s*:\s*(?:"([^"]+)"|\[\s*"([^"]+)")/i;

/**
 * Organic web hits often have no thumbnail in the SERP payload (pantproject.com,
 * regional stores, …). Fetch the product page for the ones we'll actually show
 * and lift its `og:image` / JSON-LD image so the card isn't a grey box.
 * Bounded and best-effort: the top few, short timeout, failures ignored.
 */
async function backfillOgImages(products: Product[]): Promise<Product[]> {
  const targets = products.filter(
    (p) => p.source === "websearch" && !p.image_url && (p.productUrl || p.deeplink)
  );
  if (targets.length === 0) return products;

  await Promise.allSettled(
    targets.slice(0, 10).map(async (product) => {
      const url = product.productUrl || product.deeplink!;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3200);
      try {
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { "User-Agent": "Mozilla/5.0 (compatible; ACPShopBot/1.0)", Accept: "text/html" },
        });
        if (!res.ok) return;
        const html = (await res.text()).slice(0, 120_000);
        const found =
          html.match(OG_IMAGE_RE)?.[1] ||
          html.match(OG_IMAGE_RE_REV)?.[1] ||
          (html.match(LD_IMAGE_RE) ? html.match(LD_IMAGE_RE)![1] || html.match(LD_IMAGE_RE)![2] : "");
        if (found && /^https?:\/\//i.test(found) && !/\b(logo|sprite|placeholder|favicon)\b/i.test(found)) {
          product.image_url = found.replace(/&amp;/g, "&");
        }
      } catch {
        /* offline / blocked / slow — leave the card imageless */
      } finally {
        clearTimeout(timer);
      }
    })
  );
  return products;
}
