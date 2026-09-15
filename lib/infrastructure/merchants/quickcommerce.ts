import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { isPurchasable, type Product } from "@/lib/domain/product";
import { keepRelevantProducts } from "@/lib/domain/shopping/bind-intent";
import { catalogSearchQuery } from "@/lib/domain/shopping/search-query";
import { PLATFORM_CATEGORY } from "@/lib/domain/taxonomy";
import { ttlEntry, ttlSet } from "@/lib/infrastructure/cache/ttl";
import { quickCommerceListingUrl } from "@/lib/domain/shopping/merchant-link";
import { emitProtocolTrace } from "@/lib/infrastructure/protocol/trace";

const GROUP_SEARCH = "https://api.quickcommerceapi.com/v1/groupsearch";

/** Thrown when the upstream times out / errors, as opposed to answering empty. */
class QcUpstreamError extends Error {
  constructor(message = "quickcommerce upstream unavailable") {
    super(message);
    this.name = "QcUpstreamError";
  }
}

export const QUICKCOMMERCE_PLATFORMS = [
  "BlinkIt",
  "Zepto",
  "Swiggy",
  "BigBasket",
  "DMart",
  "JioMart",
  "Amazon",
  "Nykaa",
  "Myntra",
  "Flipkart",
] as const;

const PINCODE_PLATFORMS = new Set(["DMart", "JioMart", "Minutes"]);

type QcProduct = {
  id?: string | number;
  name?: string;
  brand?: string;
  available?: boolean;
  images?: string[];
  mrp?: number;
  offer_price?: number;
  quantity?: string;
  inventory?: number;
  rating?: number;
  rating_count?: number;
  ratingCount?: number;
  platform?: { name?: string; sla?: string };
  deeplink?: string;
};

function credentials() {
  const enabled = process.env.QUICKCOMMERCE_ENABLED?.trim().toLowerCase();
  if (enabled !== "true" && enabled !== "1" && enabled !== "yes") return null;
  const apiKey = process.env.QUICKCOMMERCE_API_KEY?.trim();
  if (!apiKey) return null;
  const fromEnv = process.env.QUICKCOMMERCE_PLATFORMS?.trim();
  const platforms = fromEnv
    ? fromEnv
        .split(",")
        .map((name) => name.trim())
        .filter(Boolean)
    : [...QUICKCOMMERCE_PLATFORMS];
  return {
    apiKey,
    platforms,
    lat: process.env.QUICKCOMMERCE_LAT?.trim() || "12.90",
    lon: process.env.QUICKCOMMERCE_LON?.trim() || "77.66",
    pincode: process.env.QUICKCOMMERCE_PINCODE?.trim() || "560001",
  };
}

export function quickCommerceConfigured(): boolean {
  return credentials() !== null;
}

function slaToDays(sla?: string): number {
  if (!sla) return 2;
  if (/\d+\s*min/i.test(sla)) return 1;
  const days = sla.match(/(\d+)\s*day/i);
  if (days) return Math.max(1, parseInt(days[1], 10));
  return 2;
}

function displayName(platform: string): string {
  if (platform === "Swiggy") return "Swiggy Instamart";
  if (platform === "Minutes") return "Flipkart Minutes";
  if (platform === "DMart") return "DMart Ready";
  return platform;
}

function mapProduct(
  raw: QcProduct,
  platform: string,
  fallbackCategory?: string
): Product | null {
  const name = raw.name?.trim();
  if (!name) return null;
  const price = Math.round(raw.offer_price ?? raw.mrp ?? 0);
  const mrp = Math.round(raw.mrp ?? price);
  const id = raw.id != null ? String(raw.id) : name.toLowerCase().replace(/\s+/g, "-");
  const brand = raw.brand?.trim();
  const titled =
    brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name;
  const merchant = displayName(raw.platform?.name || platform);
  const eta = raw.platform?.sla;
  const reviews = raw.rating_count ?? raw.ratingCount ?? 0;
  const category =
    fallbackCategory && !PLATFORM_CATEGORY[platform]?.includes("grocery")
      ? fallbackCategory
      : PLATFORM_CATEGORY[platform] || "shopping";

  return {
    id: `qc-${platform}-${id}`,
    name: titled,
    category,
    price,
    mrp: mrp || price,
    occasion_tags: [category, merchant],
    description: [brand, raw.quantity, eta ? `Get it ${eta}` : null, raw.rating != null ? `${Number(raw.rating).toFixed(1)}★` : null]
      .filter(Boolean)
      .join(" · "),
    image_url: raw.images?.[0] || "",
    stock: raw.available === false ? 0 : raw.inventory ?? 10,
    delivery_days: slaToDays(eta),
    eta,
    rating: Number((raw.rating ?? 4.1).toFixed(1)),
    review_count: reviews,
    cod: true,
    ships_from: merchant,
    variants: [],
    source: "quickcommerce",
    merchant,
    brand,
    deeplink:
      raw.deeplink?.trim() ||
      quickCommerceListingUrl(platform, id, titled) ||
      undefined,
  };
}

const GROCERY = ["BlinkIt", "Zepto", "Swiggy", "BigBasket", "DMart", "JioMart", "Minutes"];
// Nykaa also lists fashion (Nykaa Fashion), not just beauty — added here so a
// clothing/footwear search isn't limited to Myntra/Flipkart/Amazon when the
// Quick Commerce API has a 4th real fashion platform available.
const FASHION = ["Myntra", "Flipkart", "Amazon", "Nykaa"];
const HOME = ["Amazon", "Flipkart"];
const ELECTRONICS = ["Flipkart", "Amazon"];
const BEAUTY = ["Nykaa", "Amazon", "Flipkart"];
const MEDIA = ["Amazon", "Flipkart"];
/** Fashion/electronics need Amazon too — capping at 2 dropped it and left only Myntra+Flipkart. */
const MAX_FASHION_PLATFORMS = 4;
const MAX_GROCERY_PLATFORMS = 2;
// The Quick Commerce API answers in ~3–4s for a clean keyword query but
// regularly needs 7–8s for a multi-word query or a two-platform group search.
// The old 6.5s ceiling aborted those mid-flight and returned nothing; the client
// budget is 25s and only one query round runs, so 9s is safe headroom.
const SEARCH_TIMEOUT_MS = 9000;
// Once one platform has come back with results, wait only this long for the
// slower one before returning what we have (it keeps filling the cache).
const PARTIAL_DEADLINE_MS = 4500;
// Fresh window. Stale entries keep serving instantly (see ttlEntry) while a
// background refresh runs, so a longer window here is invisible to users.
const CACHE_TTL_MS = 10 * 60_000;
// Empty results are cached this long so a repeated dead-end query returns
// instantly instead of re-hitting the slow upstream.
const NEGATIVE_TTL_MS = 90_000;
const MAX_QUERIES = 2;

/** De-dupes concurrent identical searches onto a single upstream call. */
const inflight = new Map<string, Promise<Product[]>>();

function dedupe(key: string, run: () => Promise<Product[]>): Promise<Product[]> {
  const existing = inflight.get(key);
  if (existing) return existing;
  const promise = run().finally(() => inflight.delete(key));
  inflight.set(key, promise);
  return promise;
}

function refreshInBackground(key: string, run: () => Promise<Product[]>): void {
  if (inflight.has(key)) return;
  const promise = run()
    .catch(() => [] as Product[])
    .finally(() => inflight.delete(key));
  inflight.set(key, promise);
}

function spokenNoun(constraints: ConstraintSet): string | undefined {
  const raw = constraints.rawUtterance.toLowerCase();
  if (/\bkurtis?\b/.test(raw) && raw.includes("kurti")) return "kurti";
  if (constraints.productNoun === "kurta") return "kurta";
  return constraints.productNoun;
}

function liveQueries(constraints: ConstraintSet): string[] {
  const noun = spokenNoun(constraints);
  const brand = constraints.brand?.trim();
  const full = catalogSearchQuery(constraints).trim();
  const queries: string[] = [];
  const push = (value?: string) => {
    const next = value?.trim();
    if (!next) return;
    if (queries.some((item) => item.toLowerCase() === next.toLowerCase())) return;
    queries.push(next);
  };
  // Send marketplace keywords QC can match. Extra details (blue, star) rank later.
  if (brand && noun) push(`${brand} ${noun}`);
  else push(full);
  if (noun === "shoes" || noun === "shoe") {
    const blob = `${constraints.rawUtterance} ${constraints.occasion ?? ""} ${full}`.toLowerCase();
    if (brand) {
      push(`${brand} sneakers`);
      if (/\bstar\b/.test(blob) || /converse/i.test(brand)) push(`${brand} all star`);
    }
    if (/\b(lace|laces|lace[- ]?up)\b/.test(blob)) {
      push("lace-up shoes");
    }
    if (/\b(office|meeting|formal|interview|panel)\b/.test(blob)) {
      push("formal office shoes");
    }
  }
  if (queries.length === 0) push(full);
  if (queries.length === 0 && noun) push(noun);
  return queries;
}

export function pickPlatforms(
  available: string[],
  query: string,
  category?: string,
  preferredMerchant?: string
): string[] {
  const cat = (category ?? "").toLowerCase();
  const haystack = `${cat} ${query}`.toLowerCase();
  const footwear =
    cat === "footwear" || /shoe|oxford|footwear|sneaker|loafer/.test(haystack);
  const electronics =
    cat === "electronics" ||
    /laptop|notebook|macbook|chromebook|tablet|iphone|smartphone|headphones|earphones|earbuds|airpods|monitor/.test(
      haystack
    );
  const media = cat === "media" || /\b(album|vinyl|cds?|\blp\b)\b/.test(haystack);
  const prefer =
    cat === "beauty" || /lipstick|serum|makeup|perfume|skincare|nykaa/.test(haystack)
      ? BEAUTY
      : electronics
        ? ELECTRONICS
        : media
          ? MEDIA
        : footwear ||
            ["clothing", "ethnic", "jewellery", "outerwear", "accessories"].includes(cat) ||
            /kurta|kurti|saree|jeans|shirt|dress|bodycon|chappal|umbrella|fashion|myntra/.test(haystack)
          ? FASHION
          : cat === "home" ||
              /furniture|sofa|couch|table|chair|bed|mattress|wardrobe|cupboard|dining/.test(haystack)
            ? HOME
          : cat === "grocery" ||
              /milk|atta|rice|oil|bread|egg|grocery|vegetable|fruit|snack|zepto|blinkit/.test(haystack)
            ? GROCERY
            : FASHION;

  const cap = prefer === GROCERY ? MAX_GROCERY_PLATFORMS : MAX_FASHION_PLATFORMS;
  const chosen = prefer.filter((name) => available.includes(name)).slice(0, cap);
  const base = chosen.length > 0 ? chosen : available.slice(0, cap);
  if (!preferredMerchant) return base;
  const want = available.find(
    (name) =>
      name.toLowerCase() === preferredMerchant.toLowerCase() ||
      displayName(name).toLowerCase().includes(preferredMerchant.toLowerCase())
  );
  if (!want) return base;
  if (footwear && GROCERY.includes(want)) return base;
  return [want];
}

export async function searchQuickCommerceCatalog(
  constraints: ConstraintSet | string,
  category?: string
): Promise<Product[]> {
  const creds = credentials();
  if (!creds) return [];

  const parsed: ConstraintSet =
    typeof constraints === "string"
      ? { rawUtterance: constraints, searchQuery: constraints, category }
      : constraints;
  const queries = liveQueries(parsed).slice(0, MAX_QUERIES);
  if (queries.length === 0) return [];

  const narrowPlatforms = pickPlatforms(
    creds.platforms,
    queries[0],
    parsed.category,
    parsed.preferredMerchant
  );
  const widePlatforms = pickPlatforms(creds.platforms, queries[0], parsed.category);
  // One combined platform set instead of a sequential "asked store, then widen"
  // fallback — that doubled (or quadrupled) latency and tripped the 25s client
  // timeout. The asked store's platforms go first; the ranker soft-prefers it.
  const searchSet = parsed.preferredMerchant
    ? Array.from(new Set([...narrowPlatforms, ...widePlatforms])).slice(0, MAX_FASHION_PLATFORMS)
    : narrowPlatforms;

  const cacheKey = `qc:v7:${creds.pincode}:${searchSet.join(",")}:${queries.join("|")}`;
  const activeCreds: NonNullable<ReturnType<typeof credentials>> = {
    ...creds,
    platforms: searchSet,
  };
  const groceryOnly = searchSet.every((platform) => GROCERY.includes(platform));

  function fetchQuery(query: string): Promise<PlatformSearchResult> {
    return groceryOnly
      ? groupSearch(activeCreds, query, parsed.category).then((products) => ({ products, failedPlatforms: [] }))
      : searchPlatforms(activeCreds, query, parsed.category);
  }

  const runSearch = async (): Promise<Product[]> => {
    // Fire every query variant at once rather than one-after-another.
    let anySucceeded = false;
    let anyFailed = false;
    let upstreamError: unknown;
    let preferredMerchantFailed = false;
    const rounds = await Promise.all(
      queries.map((query) =>
        fetchQuery(query)
          .then(({ products, failedPlatforms }) => {
            anySucceeded = true;
            if (
              parsed.preferredMerchant &&
              failedPlatforms.some((platform) => platform.toLowerCase() === parsed.preferredMerchant!.toLowerCase())
            ) {
              preferredMerchantFailed = true;
            }
            return products;
          })
          .catch((error) => {
            anyFailed = true;
            upstreamError = error;
            return [] as Product[];
          })
      )
    );
    if (!anySucceeded && anyFailed) throw upstreamError;
    const seen = new Set<string>();
    const fetched: Product[] = [];
    for (const product of rounds.flat()) {
      if (seen.has(product.id)) continue;
      seen.add(product.id);
      fetched.push(product);
    }
    const relevant = keepRelevantProducts(fetched, parsed);
    const relaxed =
      relevant.length > 0
        ? relevant
        : keepRelevantProducts(fetched, {
            ...parsed,
            colors: undefined,
            searchQuery: [parsed.brand, parsed.productNoun].filter(Boolean).join(" ") || parsed.searchQuery,
          });
    // Both relevance passes are a strict noun/token/gender binder — on a batch of
    // otherwise-good upstream results it can legitimately come back empty (e.g. titles
    // phrased in a way the binder doesn't recognize). Don't let that zero out real,
    // purchasable candidates: hand them to the aggregator's own filter/rank pipeline
    // (and its caller's relevance step, which has its own broader fallback) instead of
    // discarding them here and negative-caching a false "nothing found".
    const result = relaxed.length > 0 ? relaxed : fetched.filter(isPurchasable);
    // A hiccup specifically on the platform the shopper asked for is worth retrying
    // sooner than the normal cache window — don't let it look like a confirmed miss.
    const matchesPreferredMerchant = (product: Product) =>
      !parsed.preferredMerchant ||
      `${product.merchant ?? ""}`.toLowerCase().includes(parsed.preferredMerchant.toLowerCase());
    if (preferredMerchantFailed && !result.some(matchesPreferredMerchant)) {
      // else: don't cache — the shopper's next try should actually reach that store.
    } else if (result.length > 0) {
      ttlSet(cacheKey, result, CACHE_TTL_MS);
    } else if (anySucceeded && !anyFailed) {
      // Upstream genuinely answered empty — cache the dead end briefly so a
      // repeated query returns instantly instead of re-hitting the slow API.
      ttlSet(cacheKey, result, NEGATIVE_TTL_MS);
    }
    // else: every variant timed out / errored — don't cache the emptiness, so
    // the shopper's next try actually reaches the store again.
    traceSearch(searchSet, queries[0], result);
    return result;
  };

  // Stale-while-revalidate: serve the last good result instantly and refresh in
  // the background when it has gone stale.
  const entry = ttlEntry<Product[]>(cacheKey);
  if (entry && entry.value.length > 0) {
    traceSearch(searchSet, queries[0], entry.value, entry.fresh ? "cache" : "stale");
    if (!entry.fresh) refreshInBackground(cacheKey, runSearch);
    return entry.value;
  }
  if (entry?.fresh && entry.value.length === 0) {
    // Fresh negative cache — don't re-hit the upstream for a known-empty query.
    traceSearch(searchSet, queries[0], [], "cache");
    return [];
  }

  return dedupe(cacheKey, runSearch);
}

function traceSearch(
  platforms: string[],
  query: string,
  result: Product[],
  mode: "live" | "cache" | "stale" = "live"
): void {
  emitProtocolTrace({
    channel: "acp",
    kind: "http",
    method: "GET",
    path: "/v1/groupsearch",
    status: 200,
    direction: "response",
    phase: "DISCOVER",
    label: `catalog.search · ${platforms.join(" + ")}`,
    payload: {
      query,
      platforms,
      ...(mode === "live" ? {} : { cached: true, stale: mode === "stale" }),
      hits: result.length,
      merchants: Array.from(new Set(result.map((product) => product.merchant).filter(Boolean))),
      products: result.slice(0, 6).map((product) => ({
        id: product.id,
        title: product.name,
        merchant: product.merchant,
        price: product.price,
      })),
    },
  });
}

async function groupSearch(
  creds: NonNullable<ReturnType<typeof credentials>>,
  q: string,
  category?: string
): Promise<Product[]> {
  const needsPincode = creds.platforms.some((platform) => PINCODE_PLATFORMS.has(platform));
  const url = new URL(GROUP_SEARCH);
  url.searchParams.set("q", q);
  url.searchParams.set("lat", creds.lat);
  url.searchParams.set("lon", creds.lon);
  url.searchParams.set("platforms", creds.platforms.join(","));
  if (needsPincode && creds.pincode) {
    url.searchParams.set("pincode", creds.pincode);
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-API-Key": creds.apiKey,
  };
  if (needsPincode && creds.pincode) {
    headers["x-geolocation-pincode"] = creds.pincode;
  }

  const payload = await fetchJson(url, headers, SEARCH_TIMEOUT_MS);
  // fetchJson returns null for a timeout / network error / non-JSON proxy page.
  // Surface that as a throw so the caller can tell "upstream hiccup" apart from
  // "upstream answered, nothing in stock" and skip poisoning the cache.
  if (!payload) throw new QcUpstreamError();
  const results = payload?.data && typeof payload.data === "object"
    ? (payload.data as { results?: Record<string, QcProduct[]> }).results
    : undefined;
  if (!results) return [];

  const products: Product[] = [];
  for (const [platform, rows] of Object.entries(results)) {
    if (!Array.isArray(rows)) continue;
    const mapped = rows
      .map((row) => mapProduct(row, platform, category))
      .filter((product): product is Product => Boolean(product))
      .slice(0, 12);
    products.push(...mapped);
  }
  return products;
}

type PlatformSearchResult = { products: Product[]; failedPlatforms: string[] };

async function searchPlatforms(
  creds: NonNullable<ReturnType<typeof credentials>>,
  q: string,
  category?: string
): Promise<PlatformSearchResult> {
  const platforms = creds.platforms.slice(0, Math.max(creds.platforms.length, 1));
  if (platforms.length <= 1) {
    if (platforms.length !== 1) return { products: [], failedPlatforms: [] };
    try {
      const products = await singleSearch({ ...creds, platforms: [platforms[0]] }, q, category);
      return { products, failedPlatforms: [] };
    } catch (error) {
      throw error;
    }
  }

  const collected: Product[][] = platforms.map(() => []);
  const failed: boolean[] = platforms.map(() => false);
  let upstreamError: unknown;
  return new Promise<PlatformSearchResult>((resolve, reject) => {
    let done = false;
    let settled = 0;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(deadline);
      if (failed.every(Boolean)) {
        reject(upstreamError ?? new QcUpstreamError());
        return;
      }
      resolve({
        products: collected.flat(),
        failedPlatforms: platforms.filter((_, i) => failed[i]),
      });
    };
    // If one platform hangs, return what the other gave us once the deadline
    // passes instead of blocking on the slow one for the full timeout.
    const deadline = setTimeout(() => {
      const hits = collected.flat().length;
      if (hits >= 8) finish();
    }, PARTIAL_DEADLINE_MS);

    platforms.forEach((platform, i) => {
      singleSearch({ ...creds, platforms: [platform] }, q, category)
        .then((rows) => {
          collected[i] = rows;
        })
        .catch((error) => {
          // Upstream hiccup on this one platform — distinct from it genuinely
          // having nothing, so the caller can avoid caching a false negative
          // for the platform the shopper actually asked for.
          failed[i] = true;
          upstreamError = error;
        })
        .finally(() => {
          settled += 1;
          if (settled === platforms.length) finish();
        });
    });
  });
}

async function singleSearch(
  creds: NonNullable<ReturnType<typeof credentials>>,
  q: string,
  category?: string
): Promise<Product[]> {
  const platform = creds.platforms[0] || "BlinkIt";
  const url = new URL("https://api.quickcommerceapi.com/v1/search");
  url.searchParams.set("q", q);
  url.searchParams.set("platform", platform);
  url.searchParams.set("lat", creds.lat);
  url.searchParams.set("lon", creds.lon);
  if (PINCODE_PLATFORMS.has(platform) && creds.pincode) {
    url.searchParams.set("pincode", creds.pincode);
  }

  const payload = await fetchJson(url, {
    Accept: "application/json",
    "X-API-Key": creds.apiKey,
  }, SEARCH_TIMEOUT_MS);
  // fetchJson returns null for a timeout / network error / non-JSON proxy page —
  // surface that as a throw so the caller can tell "upstream hiccup" apart from
  // "upstream answered, this platform has nothing" (see groupSearch above).
  if (!payload) throw new QcUpstreamError();
  const rows =
    (payload?.data as { products?: QcProduct[] } | undefined)?.products ??
    (payload?.products as QcProduct[] | undefined) ??
    [];
  return rows
    .map((row) => mapProduct(row, platform, category))
    .filter((product): product is Product => Boolean(product))
    .slice(0, 12);
}

async function fetchJson(
  url: URL,
  headers: Record<string, string>,
  timeoutMs: number
): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers,
      cache: "no-store",
      keepalive: true,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new QcUpstreamError(
        res.status === 402
          ? "Quick Commerce API requires payment or credits (HTTP 402)"
          : `Quick Commerce API unavailable (HTTP ${res.status})`
      );
    }
    // The corporate proxy can answer 200 with an HTML challenge/interstitial
    // page. Treat anything that isn't JSON as an empty result instead of
    // letting res.json() throw an "Unexpected token '<'" SyntaxError.
    const text = await res.text();
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("json") && !/^\s*[[{]/.test(text)) {
      console.warn("QuickCommerce returned non-JSON", url.pathname, contentType || "unknown");
      return null;
    }
    return JSON.parse(text) as Record<string, unknown>;
  } catch (error) {
    if (error instanceof QcUpstreamError) throw error;
    console.warn("QuickCommerce request error", url.pathname, error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
