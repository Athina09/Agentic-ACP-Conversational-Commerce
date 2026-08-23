import type { Product } from "@/lib/catalog";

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

const PLATFORM_CATEGORY: Record<string, string> = {
  BlinkIt: "grocery",
  Zepto: "grocery",
  Swiggy: "grocery",
  BigBasket: "grocery",
  DMart: "grocery",
  JioMart: "grocery",
  Minutes: "grocery",
  Amazon: "shopping",
  Nykaa: "beauty",
  Myntra: "clothing",
  Flipkart: "shopping",
};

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
};

function credentials() {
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
  const merchant = displayName(raw.platform?.name || platform);
  const eta = raw.platform?.sla;
  const reviews = raw.rating_count ?? raw.ratingCount ?? 0;
  const category =
    fallbackCategory && !PLATFORM_CATEGORY[platform]?.includes("grocery")
      ? fallbackCategory
      : PLATFORM_CATEGORY[platform] || "shopping";

  return {
    id: `qc-${platform}-${id}`,
    name,
    category,
    price,
    mrp: mrp || price,
    occasion_tags: [category, merchant],
    description: [raw.brand, raw.quantity, name].filter(Boolean).join(" · "),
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
  };
}

const GROCERY = ["BlinkIt", "Zepto", "Swiggy", "BigBasket", "DMart", "JioMart", "Minutes"];
const FASHION = ["Myntra", "Flipkart", "Amazon"];
const BEAUTY = ["Nykaa", "Amazon", "Flipkart"];
const MAX_GROUP_PLATFORMS = 4;

function pickPlatforms(available: string[], query: string, category?: string): string[] {
  const haystack = `${category ?? ""} ${query}`.toLowerCase();
  const prefer =
    /lipstick|serum|makeup|perfume|skincare|beauty|nykaa/.test(haystack)
      ? BEAUTY
      : /kurta|saree|jeans|shirt|dress|clothing|fashion|myntra/.test(haystack)
        ? FASHION
        : /milk|atta|rice|oil|bread|egg|grocery|vegetable|fruit|snack|zepto|blinkit/.test(
              haystack
            ) || /grocery/.test(haystack)
          ? GROCERY
          : [...GROCERY.slice(0, 3), "Amazon", "Flipkart"];

  const chosen = prefer.filter((name) => available.includes(name)).slice(0, MAX_GROUP_PLATFORMS);
  return chosen.length > 0 ? chosen : available.slice(0, MAX_GROUP_PLATFORMS);
}

export async function searchQuickCommerceCatalog(
  query: string,
  category?: string
): Promise<Product[]> {
  const creds = credentials();
  if (!creds) return [];

  const q = query.trim();
  if (!q) return [];

  const platforms = pickPlatforms(creds.platforms, q, category);
  const grouped = await groupSearch({ ...creds, platforms }, q, category);
  if (grouped.length > 0) return grouped;

  return singleSearch({ ...creds, platforms }, q, category);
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

  const payload = await fetchJson(url, headers, 18000);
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
      .slice(0, 2);
    products.push(...mapped);
  }
  return products;
}

async function singleSearch(
  creds: NonNullable<ReturnType<typeof credentials>>,
  q: string,
  category?: string
): Promise<Product[]> {
  const platform = process.env.QUICKCOMMERCE_PLATFORM?.trim() || creds.platforms[0] || "BlinkIt";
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
  }, 20000);
  const rows =
    (payload?.data as { products?: QcProduct[] } | undefined)?.products ??
    (payload?.products as QcProduct[] | undefined) ??
    [];
  return rows
    .map((row) => mapProduct(row, platform, category))
    .filter((product): product is Product => Boolean(product))
    .slice(0, 8);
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
