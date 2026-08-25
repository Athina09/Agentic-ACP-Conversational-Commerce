import type { Product } from "@/lib/domain/product";

type BcImage = {
  url_standard?: string;
  url_thumbnail?: string;
  is_thumbnail?: boolean;
};

type BcProduct = {
  id: number;
  name: string;
  description?: string;
  price?: number;
  sale_price?: number;
  retail_price?: number;
  calculated_price?: number;
  inventory_level?: number;
  is_visible?: boolean;
  reviews_rating_sum?: number;
  reviews_count?: number;
  availability?: string;
  images?: BcImage[];
  primary_image?: BcImage | null;
  categories?: number[];
};

function credentials() {
  const storeHash = process.env.BIGCOMMERCE_STORE_HASH?.trim();
  const accessToken = process.env.BIGCOMMERCE_ACCESS_TOKEN?.trim();
  if (!storeHash || !accessToken) return null;
  return {
    storeHash,
    accessToken,
    clientId: process.env.BIGCOMMERCE_CLIENT_ID?.trim(),
    merchant: process.env.BIGCOMMERCE_STORE_NAME?.trim() || "BigCommerce store",
    shipsFrom: process.env.BIGCOMMERCE_SHIPS_FROM?.trim() || "India",
  };
}

export function bigCommerceConfigured(): boolean {
  return credentials() !== null;
}

function stripHtml(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function searchKeyword(utterance: string): string {
  return utterance
    .replace(/(under|below|less than|within|budget of)\s*(?:rs\.?|₹)?\s*[\d,]+k?/gi, "")
    .replace(/\b(for|an|the|a|with|tomorrow|delivery)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function imageUrl(product: BcProduct): string {
  const primary = product.primary_image?.url_standard || product.primary_image?.url_thumbnail;
  if (primary) return primary;
  const thumb = product.images?.find((image) => image.is_thumbnail);
  return (
    thumb?.url_standard ||
    thumb?.url_thumbnail ||
    product.images?.[0]?.url_standard ||
    product.images?.[0]?.url_thumbnail ||
    ""
  );
}

function mapProduct(raw: BcProduct, category?: string): Product {
  const sale = raw.sale_price && raw.sale_price > 0 ? raw.sale_price : 0;
  const list = raw.calculated_price || raw.price || 0;
  const price = sale > 0 ? sale : list;
  const mrp = raw.retail_price && raw.retail_price > price ? raw.retail_price : list || price;
  const reviews = raw.reviews_count ?? 0;
  const rating =
    reviews > 0 && raw.reviews_rating_sum
      ? Number((raw.reviews_rating_sum / reviews).toFixed(1))
      : 4.2;

  return {
    id: `bc-${raw.id}`,
    name: raw.name,
    category: category || "clothing",
    price: Math.round(price),
    mrp: Math.round(mrp || price),
    occasion_tags: [],
    description: stripHtml(raw.description || raw.name),
    image_url: imageUrl(raw),
    stock: raw.inventory_level ?? 10,
    delivery_days: 3,
    rating,
    review_count: reviews,
    cod: true,
    ships_from: credentials()?.shipsFrom || "India",
    variants: [],
    source: "bigcommerce",
    merchant: credentials()?.merchant || "BigCommerce store",
  };
}

export async function searchBigCommerceCatalog(input: {
  keywords: string;
  category?: string;
  maxPrice?: number;
}): Promise<Product[]> {
  const creds = credentials();
  if (!creds) return [];

  const params = new URLSearchParams({
    include: "images,primary_image,variants",
    is_visible: "true",
    limit: "12",
    keyword_context: "shopper",
  });
  const keyword = searchKeyword(input.keywords);
  if (keyword) params.set("keyword", keyword);
  if (typeof input.maxPrice === "number" && input.maxPrice > 0) {
    params.set("price:max", String(input.maxPrice));
  }

  const url = `https://api.bigcommerce.com/stores/${creds.storeHash}/v3/catalog/products?${params.toString()}`;
  const headers: Record<string, string> = {
    Accept: "application/json",
    "X-Auth-Token": creds.accessToken,
  };
  if (creds.clientId) headers["X-Auth-Client"] = creds.clientId;

  const res = await fetch(url, { headers, cache: "no-store" });
  if (!res.ok) {
    console.warn("BigCommerce catalog failed", res.status, await res.text().catch(() => ""));
    return [];
  }

  const payload = (await res.json()) as { data?: BcProduct[] };
  const rows = Array.isArray(payload.data) ? payload.data : [];
  return rows
    .filter((row) => row.is_visible !== false)
    .map((row) => mapProduct(row, input.category));
}
