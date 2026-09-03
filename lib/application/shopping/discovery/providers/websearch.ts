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
    category: category || "clothing",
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

function mapOrganicItem(item: Record<string, unknown>, index: number, category?: string): Product | null {
  const title = typeof item.title === "string" ? item.title : "";
  const link = typeof item.link === "string" ? item.link : "";
  if (!title || !link) return null;
  if (!/amazon|flipkart|myntra|ajio|nykaa|meesho|tatacliq|snapdeal|shop|buy|pepperfry|urbanladder|woodenstreet|ikea|wakefit|homelane|nilkamal|godrejinterio|durian|furlenco|rentomojo/i.test(`${link} ${title}`)) {
    return null;
  }
  return {
    id: `web-org-${index}-${link.slice(-20)}`,
    name: title.slice(0, 140),
    category: category || "clothing",
    price: 0,
    mrp: 0,
    occasion_tags: [],
    description: typeof item.snippet === "string" ? item.snippet : title,
    image_url: "",
    stock: 0,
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
    availability: "unknown",
  };
}

async function fetchJson(url: string, timeoutMs: number): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: "no-store" });
    if (!res.ok) {
      logger.warn({ status: res.status, host: new URL(url).host }, "websearch provider failed");
      return null;
    }
    return (await res.json()) as Record<string, unknown>;
  } catch (error) {
    logger.warn({ error }, "websearch provider error");
    return null;
  } finally {
    clearTimeout(timer);
  }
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

  // Determine priority based on env vars
  const isSerpApi = !!process.env.SERPAPI_API_KEY?.trim() || key.length === 64; 
  // typical serpapi keys are 64 hex chars, typical searchapi.io are shorter, but we can just try both
  
  const providers = isSerpApi 
    ? ["https://serpapi.com/search.json", "https://www.searchapi.io/api/v1/search"]
    : ["https://www.searchapi.io/api/v1/search", "https://serpapi.com/search.json"];

  for (const url of providers) {
    const results = await tryProvider(url);
    if (results !== null) return results;
  }
  
  return [];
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
    const query = input.query.trim();
    if (!query) return [];
    if (serpKey()) {
      const fromSerp = await searchSearchApi(query, input.constraints.category, input.constraints.excludedBrands);
      if (fromSerp.length > 0) return fromSerp;
    }
    return searchCse(query, input.constraints.category);
  },
};
