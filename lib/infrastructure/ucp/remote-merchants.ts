import type { Product } from "@/lib/domain/product";
import { emitProtocolTrace } from "@/lib/infrastructure/protocol/trace";

export type DiscoveredMerchant = {
  origin: string;
  name: string;
  catalogSearch?: string;
  ok: boolean;
  error?: string;
};

function configuredOrigins(): string[] {
  const raw = process.env.UCP_MERCHANT_ORIGINS ?? "";
  return raw
    .split(",")
    .map((value) => value.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

function isSafeOrigin(origin: string): boolean {
  try {
    const url = new URL(origin);
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      return false;
    }
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

async function fetchJson(url: string): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function catalogSearchUrl(origin: string, profile: unknown): string {
  const root = asRecord(profile);
  const ucp = asRecord(root?.ucp) ?? root;
  const capabilities = asRecord(ucp?.capabilities);
  const search = capabilities?.["dev.ucp.shopping.catalog.search"];
  if (Array.isArray(search)) {
    const first = asRecord(search[0]);
    if (typeof first?.endpoint === "string") return first.endpoint;
  }
  return `${origin}/api/ucp/catalog/search`;
}

function merchantName(origin: string, profile: unknown): string {
  const root = asRecord(profile);
  const merchant = asRecord(root?.merchant);
  if (typeof merchant?.name === "string") return merchant.name;
  return new URL(origin).hostname;
}

function rupeesFromPrice(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 10000 ? Math.round(value / 100) : Math.round(value);
  }
  const obj = asRecord(value);
  if (obj && typeof obj.amount === "number") {
    return Math.round(obj.amount / 100);
  }
  return null;
}

function adaptProduct(raw: unknown, merchant: string, origin: string): Product | null {
  const item = asRecord(raw);
  if (!item) return null;
  const id = typeof item.id === "string" ? item.id : null;
  const name = typeof item.title === "string" ? item.title : typeof item.name === "string" ? item.name : null;
  const image =
    typeof item.image_url === "string"
      ? item.image_url
      : typeof item.image === "string"
        ? item.image
        : "";
  const price = rupeesFromPrice(item.price);
  if (!id || !name || price === null) return null;

  const mrp = rupeesFromPrice(item.mrp) ?? Math.round(price * 1.25);
  return {
    id: `ucp:${new URL(origin).hostname}:${id}`,
    name,
    category: typeof item.category === "string" ? item.category : "clothing",
    price,
    mrp,
    occasion_tags: Array.isArray(item.occasion_tags)
      ? item.occasion_tags.filter((tag): tag is string => typeof tag === "string")
      : ["casual"],
    description: typeof item.description === "string" ? item.description : name,
    image_url: image,
    stock: typeof item.stock === "number" ? item.stock : 10,
    delivery_days: 3,
    rating: typeof item.rating === "number" ? item.rating : 4.2,
    review_count: typeof item.review_count === "number" ? item.review_count : 0,
    cod: item.cod !== false,
    ships_from: typeof item.ships_from === "string" ? item.ships_from : "India",
    variants: [],
    source: "ucp",
    merchant,
  };
}

export async function discoverConfiguredMerchants(): Promise<DiscoveredMerchant[]> {
  const origins = configuredOrigins().filter(isSafeOrigin);
  return Promise.all(
    origins.map(async (origin) => {
      const profile = await fetchJson(`${origin}/.well-known/ucp`);
      emitProtocolTrace({
        channel: "ucp",
        kind: "http",
        method: "GET",
        path: `${origin}/.well-known/ucp`,
        status: profile ? 200 : 404,
        direction: "response",
        phase: "DISCOVER",
        label: `GET ${origin}/.well-known/ucp`,
        payload: profile ?? { error: "No /.well-known/ucp profile" },
      });
      if (!profile) {
        return { origin, name: origin, ok: false, error: "No /.well-known/ucp profile" };
      }
      return {
        origin,
        name: merchantName(origin, profile),
        catalogSearch: catalogSearchUrl(origin, profile),
        ok: true,
      };
    })
  );
}

export async function searchRemoteUcpMerchants(query: string): Promise<{
  products: Product[];
  merchants: DiscoveredMerchant[];
}> {
  const merchants = await discoverConfiguredMerchants();
  const products: Product[] = [];

  await Promise.all(
    merchants
      .filter((merchant) => merchant.ok && merchant.catalogSearch)
      .map(async (merchant) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 6000);
        try {
          emitProtocolTrace({
            channel: "ucp",
            kind: "http",
            method: "POST",
            path: merchant.catalogSearch,
            direction: "request",
            phase: "DISCOVER",
            label: `POST catalog.search · ${merchant.name}`,
            payload: {
              query,
              context: { currency: "INR", country: "IN" },
              pagination: { limit: 8 },
            },
          });
          const res = await fetch(merchant.catalogSearch!, {
            method: "POST",
            headers: { "Content-Type": "application/json", Accept: "application/json" },
            body: JSON.stringify({
              query,
              context: { currency: "INR", country: "IN" },
              pagination: { limit: 8 },
            }),
            signal: controller.signal,
            cache: "no-store",
          });
          if (!res.ok) return;
          const posted = await res.json();
          const list = Array.isArray(posted?.products)
            ? posted.products
            : Array.isArray(posted?.items)
              ? posted.items
              : [];
          emitProtocolTrace({
            channel: "ucp",
            kind: "http",
            method: "POST",
            path: merchant.catalogSearch,
            status: res.status,
            direction: "response",
            phase: "DISCOVER",
            label: `POST catalog.search · ${merchant.name} · ${res.status}`,
            payload: {
              hits: list.length,
              products: list.slice(0, 5).map((item: unknown) => {
                const row = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
                return { id: row.id, title: row.title ?? row.name, price: row.price };
              }),
            },
          });
          for (const item of list) {
            const product = adaptProduct(item, merchant.name, merchant.origin);
            if (product) products.push(product);
          }
        } catch {
          merchant.ok = false;
          merchant.error = "catalog.search failed";
        } finally {
          clearTimeout(timer);
        }
      })
  );

  return { products, merchants };
}
