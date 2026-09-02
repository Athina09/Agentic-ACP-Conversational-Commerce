import type { Product } from "@/lib/domain/product";

const API = "https://creatorsapi.amazon/catalog/v1/searchItems";

type TokenCache = {
  accessToken: string;
  expiresAt: number;
};

type GlobalAmazon = typeof globalThis & {
  __amazonCreatorsToken?: TokenCache;
};

function credentials() {
  const clientId = process.env.AMAZON_CREATORS_CLIENT_ID?.trim();
  const clientSecret = process.env.AMAZON_CREATORS_CLIENT_SECRET?.trim();
  const partnerTag = process.env.AMAZON_CREATORS_PARTNER_TAG?.trim();
  const marketplace = process.env.AMAZON_CREATORS_MARKETPLACE?.trim() || "www.amazon.in";
  if (!clientId || !clientSecret || !partnerTag) return null;
  return { clientId, clientSecret, partnerTag, marketplace };
}

export function amazonCreatorsConfigured(): boolean {
  return credentials() !== null;
}

function tokenUrl() {
  const version = process.env.AMAZON_CREATORS_VERSION?.trim() || "3.2";
  if (version.startsWith("3.1")) return "https://api.amazon.com/auth/o2/token";
  if (version.startsWith("3.3")) return "https://api.amazon.co.jp/auth/o2/token";
  return "https://api.amazon.co.uk/auth/o2/token";
}

function searchIndex(category?: string): string {
  if (!category) return "All";
  if (/(footwear|clothing|ethnic|jewellery|outerwear|accessories)/i.test(category)) {
    return "Fashion";
  }
  return "All";
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function nestedString(root: unknown, path: string[]): string | undefined {
  let current: unknown = root;
  for (const key of path) {
    const record = asRecord(current);
    if (!record) return undefined;
    current = record[key];
  }
  return typeof current === "string" ? current : undefined;
}

function nestedNumber(root: unknown, path: string[]): number | undefined {
  let current: unknown = root;
  for (const key of path) {
    const record = asRecord(current);
    if (!record) return undefined;
    current = record[key];
  }
  return typeof current === "number" ? current : undefined;
}

async function getAccessToken(clientId: string, clientSecret: string): Promise<string | null> {
  const g = globalThis as GlobalAmazon;
  if (g.__amazonCreatorsToken && g.__amazonCreatorsToken.expiresAt > Date.now() + 30_000) {
    return g.__amazonCreatorsToken.accessToken;
  }

  const res = await fetch(tokenUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: clientId,
      client_secret: clientSecret,
      scope: "creatorsapi::default",
    }),
    cache: "no-store",
  });
  if (!res.ok) {
    console.warn("Amazon Creators token failed", res.status);
    return null;
  }
  const body = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!body.access_token) return null;
  g.__amazonCreatorsToken = {
    accessToken: body.access_token,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
  };
  return body.access_token;
}

function mapItem(item: unknown, category?: string): Product | null {
  const record = asRecord(item);
  if (!record) return null;
  const asin = typeof record.asin === "string" ? record.asin : null;
  const title =
    nestedString(record, ["itemInfo", "title", "displayValue"]) ??
    nestedString(record, ["title"]);
  if (!asin || !title) return null;

  const image =
    nestedString(record, ["images", "primary", "large", "url"]) ??
    nestedString(record, ["images", "primary", "medium", "url"]) ??
    nestedString(record, ["images", "primary", "small", "url"]) ??
    "";

  const listings = asRecord(record.offersV2)?.listings;
  const firstListing = Array.isArray(listings) ? asRecord(listings[0]) : null;
  const amount =
    nestedNumber(firstListing, ["price", "money", "amount"]) ??
    nestedNumber(firstListing, ["price", "amount"]) ??
    0;
  const currency =
    nestedString(firstListing, ["price", "money", "currency"]) ??
    nestedString(firstListing, ["price", "currency"]) ??
    "INR";
  const price = currency === "INR" && amount > 1000 ? Math.round(amount / 100) : Math.round(amount);
  const saving = nestedNumber(firstListing, ["savingBasis", "money", "amount"]);
  const mrp =
    saving && currency === "INR" && saving > 1000
      ? Math.round(saving / 100)
      : price;

  const rating = nestedNumber(record, ["customerReviews", "starRating"]) ?? 4.1;
  const reviews = nestedNumber(record, ["customerReviews", "count"]) ?? 0;
  const features = asRecord(asRecord(record.itemInfo)?.features)?.displayValues;
  const description = Array.isArray(features)
    ? features.filter((line): line is string => typeof line === "string").slice(0, 3).join(" ")
    : title;

  return {
    id: `amz-${asin}`,
    name: title,
    category: category || "clothing",
    price: price || 0,
    mrp: mrp || price || 0,
    occasion_tags: [],
    description,
    image_url: image,
    stock: price > 0 ? 20 : 0,
    delivery_days: 3,
    rating: Number(rating.toFixed(1)),
    review_count: reviews,
    cod: true,
    ships_from: "Amazon.in",
    variants: [],
    source: "amazon",
    merchant: "Amazon.in",
    deeplink: `https://www.amazon.in/dp/${asin}`,
    productUrl: `https://www.amazon.in/dp/${asin}`,
  };
}

export async function searchAmazonCatalog(input: {
  keywords: string;
  category?: string;
  maxPrice?: number;
}): Promise<Product[]> {
  const creds = credentials();
  if (!creds) return [];

  const token = await getAccessToken(creds.clientId, creds.clientSecret);
  if (!token) return [];

  const body: Record<string, unknown> = {
    keywords: input.keywords,
    partnerTag: creds.partnerTag,
    marketplace: creds.marketplace,
    itemCount: 8,
    searchIndex: searchIndex(input.category),
    resources: [
      "images.primary.large",
      "images.primary.medium",
      "itemInfo.title",
      "itemInfo.features",
      "offersV2.listings.price",
      "customerReviews.starRating",
      "customerReviews.count",
    ],
  };
  if (typeof input.maxPrice === "number" && input.maxPrice > 0) {
    body.maxPrice = Math.round(input.maxPrice * 100);
  }

  const res = await fetch(API, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "x-marketplace": creds.marketplace,
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) {
    console.warn("Amazon SearchItems failed", res.status, await res.text().catch(() => ""));
    return [];
  }

  const payload = await res.json();
  const items = asRecord(asRecord(payload)?.itemsResult)?.items;
  if (!Array.isArray(items)) return [];
  return items
    .map((item) => mapItem(item, input.category))
    .filter((product): product is Product => Boolean(product));
}
