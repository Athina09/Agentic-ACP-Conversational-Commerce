import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { Product } from "@/lib/domain/product";
import { keepRelevantProducts } from "@/lib/domain/shopping/bind-intent";
import { catalogSearchQuery, extractFabric } from "@/lib/domain/shopping/search-query";
import { PLATFORM_CATEGORY } from "@/lib/domain/taxonomy";
import { ttlGet, ttlSet } from "@/lib/infrastructure/cache/ttl";
import { quickCommerceListingUrl } from "@/lib/domain/shopping/merchant-link";
import { emitProtocolTrace } from "@/lib/infrastructure/protocol/trace";

const GROUP_SEARCH = "https://api.quickcommerceapi.com/v1/groupsearch";

export const QUICKCOMMERCE_PLATFORMS = [
  "BlinkIt",
  "Zepto",
  "Swiggy",
  "BigBasket",
  "DMart",
  "JioMart",
  "Minutes",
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
      quickCommerceListingUrl(platform, id) ||
      undefined,
  };
}

const GROCERY = ["BlinkIt", "Zepto", "Swiggy", "BigBasket", "DMart", "JioMart", "Minutes"];
const FASHION = ["Myntra", "Flipkart", "Amazon"];
const ELECTRONICS = ["Flipkart", "Amazon"];
const BEAUTY = ["Nykaa", "Amazon", "Flipkart"];
const MEDIA = ["Amazon", "Flipkart"];
const MAX_GROUP_PLATFORMS = 2;
const SEARCH_TIMEOUT_MS = 3500;
const CACHE_TTL_MS = 90_000;
const MAX_QUERIES = 2;

function spokenNoun(constraints: ConstraintSet): string | undefined {
  const raw = constraints.rawUtterance.toLowerCase();
  if (/\bkurtis?\b/.test(raw) && raw.includes("kurti")) return "kurti";
  if (constraints.productNoun === "kurta") return "kurta";
  return constraints.productNoun;
}

function liveQueries(constraints: ConstraintSet): string[] {
  const noun = spokenNoun(constraints);
  const brand = constraints.brand?.trim();
  const audience = constraints.audience;
  const full = catalogSearchQuery(constraints).trim();
  const queries: string[] = [];
  const push = (value?: string) => {
    const next = value?.trim();
    if (!next) return;
    if (queries.some((item) => item.toLowerCase() === next.toLowerCase())) return;
    queries.push(next);
  };
  if (brand && noun) push(`${brand} ${noun}`);
  const fabric = extractFabric(`${constraints.rawUtterance} ${full}`);
  if (fabric && noun) push(`${fabric} ${noun}`);
  if (noun === "shoes" || noun === "shoe") {
    const blob = `${constraints.rawUtterance} ${constraints.occasion ?? ""} ${full}`.toLowerCase();
    if (/\b(lace|laces|lace[- ]?up)\b/.test(blob)) {
      push("lace-up shoes");
      push("formal lace shoes");
    }
    if (/\b(office|meeting|formal|interview|panel)\b/.test(blob)) {
      push("formal office shoes");
      push("formal shoes");
    }
  }
  push(full);
  if (audience && noun && noun !== "shoes" && noun !== "shoe") push(`${audience} ${noun}`);
  if (constraints.maxPrice && constraints.maxPrice >= 800) {
    if (noun === "saree" && (constraints.priceIntent === "around" || constraints.maxPrice >= 2000)) {
      push("silk saree");
      push("banarasi silk saree");
    }
    if (noun) push(`${noun} under ${constraints.maxPrice}`);
  }
  if (noun && full.toLowerCase() !== noun) push(noun);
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
    /laptop|notebook|macbook|chromebook|tablet|iphone|smartphone|headphones|earbuds|monitor/.test(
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
          : cat === "grocery" ||
              /milk|atta|rice|oil|bread|egg|grocery|vegetable|fruit|snack|zepto|blinkit/.test(haystack)
            ? GROCERY
            : FASHION;

  const chosen = prefer.filter((name) => available.includes(name)).slice(0, MAX_GROUP_PLATFORMS);
  const base = chosen.length > 0 ? chosen : available.slice(0, MAX_GROUP_PLATFORMS);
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

  const platforms = pickPlatforms(
    creds.platforms,
    queries[0],
    parsed.category,
    parsed.preferredMerchant
  );

  const cacheKey = `qc:v2:${creds.pincode}:${platforms.join(",")}:${queries.join("|")}`;
  const cached = ttlGet<Product[]>(cacheKey);
  if (cached && cached.length > 0) {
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
        query: queries[0],
        platforms,
        cached: true,
        hits: cached.length,
        merchants: Array.from(new Set(cached.map((product) => product.merchant).filter(Boolean))),
      },
    });
    return cached;
  }

  const activeCreds: NonNullable<ReturnType<typeof credentials>> = { ...creds, platforms };

  async function fetchQuery(query: string): Promise<Product[]> {
    const groceryOnly = platforms.every((platform) => GROCERY.includes(platform));
    if (groceryOnly) {
      return groupSearch(activeCreds, query, parsed.category);
    }
    return searchPlatforms(activeCreds, query, parsed.category);
  }

  let fetched = await fetchQuery(queries[0]);
  if (fetched.length === 0 && queries[1]) {
    fetched = await fetchQuery(queries[1]);
  }
  const relevant = keepRelevantProducts(fetched, parsed);
  const result = relevant.length > 0 ? relevant : fetched;
  if (result.length > 0) ttlSet(cacheKey, result, CACHE_TTL_MS);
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
      query: queries[0],
      platforms,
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
  return result;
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

async function searchPlatforms(
  creds: NonNullable<ReturnType<typeof credentials>>,
  q: string,
  category?: string
): Promise<Product[]> {
  const platforms = creds.platforms.slice(0, MAX_GROUP_PLATFORMS);
  const batches = await Promise.all(
    platforms.map((platform) => singleSearch({ ...creds, platforms: [platform] }, q, category))
  );
  return batches.flat();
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
    const res = await fetch(url, { headers, cache: "no-store", signal: controller.signal });
    if (!res.ok) {
      console.warn("QuickCommerce request failed", url.pathname, res.status);
      return null;
    }
    return (await res.json()) as Record<string, unknown>;
  } catch (error) {
    console.warn("QuickCommerce request error", url.pathname, error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
