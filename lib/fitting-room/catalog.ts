import type { FittingProduct } from "@/lib/fitting-room/products";
import { toFittingProduct } from "@/lib/fitting-room/fitting-product";
import type { Product } from "@/lib/domain/product";
import { quickCommerceListingUrl } from "@/lib/domain/shopping/merchant-link";
import { rememberProducts, getLocalProducts } from "@/lib/infrastructure/persistence/catalog";
import { ttlEntry, ttlGet, ttlSet } from "@/lib/infrastructure/cache/ttl";

const SEARCH_URL = "https://api.quickcommerceapi.com/v1/search";
const CACHE_TTL_MS = 15 * 60_000;
const HARD_TIMEOUT_MS = 4_500;
const PLATFORMS = ["Amazon", "Flipkart"] as const;

export type FittingMerchant = "Amazon" | "Flipkart" | "all";

type QcProduct = {
  id?: string | number;
  name?: string;
  brand?: string;
  available?: boolean;
  images?: string[];
  mrp?: number;
  offer_price?: number;
  deeplink?: string;
  rating?: number;
  rating_count?: number;
  ratingCount?: number;
  inventory?: number;
  platform?: { name?: string; sla?: string };
};

type CatalogResult = {
  products: FittingProduct[];
  query: string;
  merchants: string[];
  cached?: boolean;
  partial?: boolean;
};

const inflight = new Map<string, Promise<CatalogResult>>();

function slaToDays(sla?: string): number {
  if (!sla) return 2;
  if (/\d+\s*min/i.test(sla)) return 1;
  const days = sla.match(/(\d+)\s*day/i);
  if (days) return Math.max(1, parseInt(days[1], 10));
  return 2;
}

function normalizeQuery(raw: string): string {
  const q = raw.trim().replace(/\s+/g, " ").slice(0, 80);
  return q || "jackets";
}

function platformsFor(merchant: FittingMerchant): string[] {
  if (merchant === "Amazon") return ["Amazon"];
  if (merchant === "Flipkart") return ["Flipkart"];
  return [...PLATFORMS];
}

function mapRow(raw: QcProduct, platform: string, categoryHint: string): Product | null {
  const name = raw.name?.trim();
  const image = raw.images?.find((url) => Boolean(url?.trim()))?.trim();
  const priceNum = Math.round(raw.offer_price ?? raw.mrp ?? 0);
  const mrpNum = Math.round(raw.mrp ?? priceNum);
  if (!name || !image || priceNum <= 0) return null;

  const brand = raw.brand?.trim();
  const titled =
    brand && !name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${name}` : name;
  const rawId = raw.id != null ? String(raw.id) : titled.toLowerCase().replace(/\s+/g, "-");
  const merchant = raw.platform?.name?.trim() || platform;
  const eta = raw.platform?.sla;
  const reviews = raw.rating_count ?? raw.ratingCount ?? 0;

  return {
    id: `qc-${platform}-${rawId}`,
    name: titled,
    category: categoryHint,
    price: priceNum,
    mrp: mrpNum || priceNum,
    occasion_tags: [categoryHint, merchant],
    description: [
      brand,
      eta ? `Get it ${eta}` : null,
      raw.rating != null ? `${Number(raw.rating).toFixed(1)}★` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    image_url: image,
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
      quickCommerceListingUrl(platform, rawId, titled) ||
      undefined,
  };
}

function mapRows(
  rows: QcProduct[],
  platform: string,
  categoryHint: string,
  limit: number
): Product[] {
  const out: Product[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const mapped = mapRow(row, platform, categoryHint);
    if (!mapped) continue;
    const key = `${mapped.merchant}:${mapped.name.toLowerCase().slice(0, 80)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(mapped);
    if (out.length >= limit) break;
  }
  return out;
}

function interleave(groups: Product[][]): Product[] {
  const max = Math.max(0, ...groups.map((g) => g.length));
  const mixed: Product[] = [];
  for (let i = 0; i < max; i++) {
    for (const group of groups) {
      if (group[i]) mixed.push(group[i]);
    }
  }
  return mixed;
}

async function searchPlatform(
  apiKey: string,
  platform: string,
  query: string,
  lat: string,
  lon: string,
  perPlatform: number,
  signal?: AbortSignal
): Promise<Product[]> {
  const url = new URL(SEARCH_URL);
  url.searchParams.set("q", query);
  url.searchParams.set("platform", platform);
  url.searchParams.set("lat", lat);
  url.searchParams.set("lon", lon);

  const controller = new AbortController();
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), HARD_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json", "X-API-Key": apiKey },
      cache: "no-store",
      keepalive: true,
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const payload = (await res.json()) as {
      data?: { products?: QcProduct[] };
      products?: QcProduct[];
    };
    const rows = payload.data?.products ?? payload.products ?? [];
    return mapRows(rows, platform, query.split(/\s+/)[0] || "Fashion", perPlatform);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

async function searchPlatformsFast(
  apiKey: string,
  platforms: string[],
  query: string,
  lat: string,
  lon: string,
  perPlatform: number,
  limit: number,
  onFull?: (products: Product[]) => void
): Promise<{ products: Product[]; partial: boolean }> {
  if (platforms.length === 1) {
    const only = await searchPlatform(apiKey, platforms[0], query, lat, lon, limit);
    return { products: only.slice(0, limit), partial: false };
  }

  const groups: Product[][] = platforms.map(() => []);
  let resolvedPartial = false;

  const products = await new Promise<Product[]>((resolve) => {
    let done = false;
    const finish = (partial: boolean) => {
      if (done) return;
      done = true;
      resolvedPartial = partial;
      resolve(interleave(groups).slice(0, limit));
    };

    const hard = setTimeout(() => finish(true), HARD_TIMEOUT_MS);

    const tasks = platforms.map((platform, i) =>
      searchPlatform(apiKey, platform, query, lat, lon, perPlatform).then((rows) => {
        groups[i] = rows;
        if (rows.length > 0) finish(true);
        return rows;
      })
    );

    void Promise.allSettled(tasks).then(() => {
      clearTimeout(hard);
      const full = interleave(groups).slice(0, limit);
      if (!done) {
        finish(false);
      } else if (full.length > 0) {
        onFull?.(full);
      }
    });
  });

  return { products, partial: resolvedPartial };
}

export function warmFittingCatalog(queries: string[] = ["jackets", "sarees", "dresses"]) {
  for (const q of queries) {
    void fetchFittingCatalog({ query: q, merchant: "all", limit: 16 }).catch(() => undefined);
  }
}

export async function fetchFittingCatalog(input: {
  query?: string;
  merchant?: FittingMerchant;
  limit?: number;
}): Promise<CatalogResult> {
  const query = normalizeQuery(input.query || "jackets");
  const merchant = input.merchant || "all";
  const limit = Math.min(Math.max(input.limit ?? 16, 6), 24);
  const platforms = platformsFor(merchant);
  const cacheKey = `fitting-room:v3:${merchant}:${query.toLowerCase()}:${limit}`;

  const cached = ttlGet<Product[]>(cacheKey);
  if (cached?.length) {
    rememberProducts(cached);
    return {
      products: cached.map(toFittingProduct).slice(0, limit),
      query,
      merchants: platforms,
      cached: true,
    };
  }

  const existing = inflight.get(cacheKey);
  if (existing) return existing;

  const apiKey = process.env.QUICKCOMMERCE_API_KEY?.trim();
  const enabled = process.env.QUICKCOMMERCE_ENABLED?.trim().toLowerCase();

  const getFallbackProducts = () => {
    const local = getLocalProducts();
    const queryLower = query.toLowerCase();
    const matches = local.filter((p) => {
      if (
        merchant !== "all" &&
        p.merchant &&
        !p.merchant.toLowerCase().includes(merchant.toLowerCase()) &&
        !p.ships_from?.toLowerCase().includes(merchant.toLowerCase())
      ) {
        return false;
      }
      return (
        p.name.toLowerCase().includes(queryLower) ||
        p.category.toLowerCase().includes(queryLower) ||
        (p.description && p.description.toLowerCase().includes(queryLower)) ||
        (p.occasion_tags && p.occasion_tags.some((t) => t.toLowerCase().includes(queryLower)))
      );
    });
    const fallback = (matches.length > 0 ? matches : local).slice(0, limit);
    return fallback.map(toFittingProduct);
  };

  if (!apiKey || (enabled !== "true" && enabled !== "1" && enabled !== "yes")) {
    return { products: getFallbackProducts(), query, merchants: platforms };
  }

  const lat = process.env.QUICKCOMMERCE_LAT?.trim() || "12.90";
  const lon = process.env.QUICKCOMMERCE_LON?.trim() || "77.66";
  const perPlatform = Math.ceil(limit / platforms.length) + 1;

  const promise = (async (): Promise<CatalogResult> => {
    const { products, partial } = await searchPlatformsFast(
      apiKey,
      platforms,
      query,
      lat,
      lon,
      perPlatform,
      limit,
      (full) => {
        rememberProducts(full);
        ttlSet(cacheKey, full, CACHE_TTL_MS);
      }
    );

    if (products.length > 0) {
      rememberProducts(products);
      ttlSet(cacheKey, products, partial ? 45_000 : CACHE_TTL_MS);
      return {
        products: products.map(toFittingProduct),
        query,
        merchants: platforms,
        partial,
      };
    }

    // Live call came back empty — check cache first then fall back to local products
    const stale = ttlEntry<Product[]>(cacheKey);
    if (stale?.value.length) {
      rememberProducts(stale.value);
      return {
        products: stale.value.map(toFittingProduct).slice(0, limit),
        query,
        merchants: platforms,
        cached: true,
        partial: true,
      };
    }

    return {
      products: getFallbackProducts(),
      query,
      merchants: platforms,
      partial,
    };
  })().finally(() => {
    inflight.delete(cacheKey);
  });

  inflight.set(cacheKey, promise);
  return promise;
}
