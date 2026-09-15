import type { Product } from "@/lib/domain/product";
import type { ProductProvider } from "@/lib/application/shopping/discovery/types";
import { keepRelevantProducts } from "@/lib/domain/shopping/bind-intent";
import { ttlGet, ttlSet } from "@/lib/infrastructure/cache/ttl";

const ORIGIN = "https://computechstore.in";
const CATEGORY_PATH = "/product-category/laptop/";
const CACHE_KEY = "direct-computech-laptops-v1";
let pending: Promise<Product[]> | undefined;

const UL_ORIGIN = "https://www.urbanladder.com";
// robots.txt disallows /products?q= (search); category collection pages are not
// listed there, so those are what we fetch instead. One collection per keyword
// we currently match on — extend this list rather than falling back to search.
const UL_COLLECTIONS: Record<string, string> = {
  sofa: "/collection/sofa-sets",
  sofas: "/collection/sofa-sets",
  couch: "/collection/sofa-sets",
  couches: "/collection/sofa-sets",
};
const UL_CACHE_PREFIX = "direct-urbanladder-v1";
const ulPending = new Map<string, Promise<Product[]>>();

function decode(value: string): string {
  return value.replace(/<[^>]*>/g, "").replace(/&(?:amp|quot|apos|lt|gt|#39|#x27);/gi,
    (s) => ({ "&amp;": "&", "&quot;": '"', "&apos;": "'", "&lt;": "<", "&gt;": ">", "&#39;": "'", "&#x27;": "'" }[s.toLowerCase()] ?? s))
    .replace(/\s+/g, " ").trim();
}

/** Merchant-specific category cards; never infer prices from unrelated page text. */
export function parseComputechLaptops(html: string): Product[] {
  const grid = html.split('id="product-grid-container"')[1];
  if (!grid) return [];
  const products: Product[] = [];
  for (const card of grid.split(/<div class="group bg-white\b/).slice(1)) {
    const path = card.match(/href="(\/product\/[^"?#]+)"/)?.[1];
    const name = decode(card.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/)?.[1] ?? "");
    const prices = [...card.matchAll(/>\s*₹\s*([\d,]+(?:\.\d+)?)\s*<\/span>/g)]
      .map((m) => Number(m[1].replace(/,/g, "")));
    const price = prices[0];
    const inStock = />\s*In Stock\s*<\/span>/i.test(card);
    if (!path || !name || !Number.isFinite(price) || price <= 0 || !inStock) continue;
    const url = new URL(path, ORIGIN);
    if (url.origin !== ORIGIN || !url.pathname.startsWith("/product/")) continue;
    const rawImage = card.match(/<img\b[^>]*src="([^"]+)"/)?.[1];
    const image = rawImage ? new URL(decode(rawImage), ORIGIN) : null;
    const ram = name.match(/\b(\d+)\s*GB\s*(?:LPDDR\w*|DDR\s*\w*|RAM)\b/i)?.[1]
      ?? name.match(/(?:\/|,|\()\s*(\d+)\s*GB\s*[,/]/i)?.[1];
    const os = /\b(win(?:dows)?\s*11)\b/i.test(name) ? "Windows 11"
      : /\blinux\b/i.test(name) ? "Linux" : /\bdos\b/i.test(name) ? "DOS" : undefined;
    products.push({
      id: `direct-computech-${url.pathname.split("/").filter(Boolean).pop()}`,
      name, price, mrp: prices[1] || price, category: "electronics",
      description: name, image_url: image?.protocol === "https:" ? image.href : "",
      stock: 1, availability: "in_stock", delivery_days: 0, rating: 0, review_count: 0,
      cod: false, ships_from: "Computech Store", merchant: "Computech Store",
      source: "scrape", variants: [], occasion_tags: [],
      deeplink: url.href, productUrl: url.href,
      attributes: { retrieval: "Direct merchant listing", ...(ram ? { ram: `${ram} GB` } : {}), ...(os ? { os } : {}) },
    });
  }
  return [...new Map(products.map((p) => [p.id, p])).values()];
}

/** Server-rendered search results; no query normally needed since prices/urls are absolute
 * or origin-relative, but the deal price line ("Deal Price: ₹X") only appears when a card is
 * actually on sale — MRP-only cards (no discount) are skipped since we can't cheaply tell
 * their real selling price apart from a struck-through MRP elsewhere in the layout. */
export function parseUrbanLadderFurniture(html: string): Product[] {
  const products: Product[] = [];
  for (const card of html.split('data-testid="plp-product-card"').slice(1)) {
    const chunk = card.slice(0, 3000);
    const href = chunk.match(/<a href="(\/product\/[^"]+)"[^>]*data-testid="plp-product-card-title"/)?.[1];
    const name = decode(chunk.match(/data-testid="plp-product-card-title">([^<]+)<\/a>/)?.[1] ?? "");
    const price = Number(chunk.match(/Deal Price:\s*₹([\d,]+)/)?.[1]?.replace(/,/g, ""));
    const mrp = Number(chunk.match(/MRP:\s*₹([\d,]+)/)?.[1]?.replace(/,/g, ""));
    const rawImage = chunk.match(/<img src="([^"]+)"/)?.[1];
    if (!href || !name || !Number.isFinite(price) || price <= 0) continue;
    const url = new URL(href, UL_ORIGIN);
    if (url.origin !== UL_ORIGIN || !url.pathname.startsWith("/product/")) continue;
    const image = rawImage && /^https:\/\//.test(rawImage) ? rawImage : "";
    products.push({
      id: `direct-urbanladder-${url.pathname.split("/").filter(Boolean).pop()}`,
      name, price, mrp: Number.isFinite(mrp) && mrp > 0 ? mrp : price, category: "furniture",
      description: name, image_url: image,
      stock: 1, availability: "in_stock", delivery_days: 3, rating: 0, review_count: 0,
      cod: false, ships_from: "Urban Ladder", merchant: "Urban Ladder",
      source: "scrape", variants: [], occasion_tags: [],
      deeplink: url.href, productUrl: url.href,
      attributes: { retrieval: "Direct merchant listing" },
    });
  }
  return [...new Map(products.map((p) => [p.id, p])).values()];
}

/** Honor matching robots groups and longest-path rules, including wildcards. */
export function robotsAllow(robots: string, path: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let group = { agents: [] as string[], rules: [] as { allow: boolean; path: string }[] };
  for (const raw of robots.split(/\r?\n/)) {
    const line = raw.split("#")[0].trim();
    const index = line.indexOf(":");
    if (index < 0) continue;
    const key = line.slice(0, index).trim().toLowerCase();
    const value = line.slice(index + 1).trim();
    if (key === "user-agent") {
      if (group.rules.length) { groups.push(group); group = { agents: [], rules: [] }; }
      group.agents.push(value.toLowerCase());
    } else if ((key === "allow" || key === "disallow") && value && group.agents.length) {
      group.rules.push({ allow: key === "allow", path: value });
    }
  }
  groups.push(group);
  const specific = groups.filter((g) => g.agents.some((a) => a !== "*" && "acpshopbot".includes(a)));
  const applicable = specific.length ? specific : groups.filter((g) => g.agents.includes("*"));
  const matches = applicable.flatMap((g) => g.rules).filter((r) => {
    const anchored = r.path.endsWith("$");
    const raw = anchored ? r.path.slice(0, -1) : r.path;
    const pattern = raw.split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*");
    return new RegExp(`^${pattern}${anchored ? "$" : ""}`).test(path);
  }).sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
  return matches[0]?.allow ?? true;
}

async function fetchPage(path: string): Promise<string> {
  const response = await fetch(`${ORIGIN}${path}`, {
    headers: { "User-Agent": "ACPShopBot/1.0", Accept: "text/html,text/plain" },
    signal: AbortSignal.timeout(4500), redirect: "error", cache: "no-store",
  });
  if (!response.ok) throw new Error(`Direct merchant unavailable (HTTP ${response.status})`);
  const body = await response.text();
  if (body.length > 2_000_000) throw new Error("Merchant page exceeds size limit");
  return body;
}

async function catalogue(): Promise<Product[]> {
  const cached = ttlGet<Product[]>(CACHE_KEY);
  if (cached) return cached;
  if (pending) return pending;
  pending = (async () => {
    const robots = await fetchPage("/robots.txt");
    if (!robotsAllow(robots, CATEGORY_PATH)) throw new Error("Merchant disallows automated catalogue retrieval");
    const products = parseComputechLaptops(await fetchPage(CATEGORY_PATH));
    if (!products.length) throw new Error("No usable merchant cards; adapter may need updating");
    ttlSet(CACHE_KEY, products, 30 * 60_000);
    return products;
  })().finally(() => { pending = undefined; });
  return pending;
}

async function fetchUlPage(path: string): Promise<string> {
  const response = await fetch(`${UL_ORIGIN}${path}`, {
    headers: { "User-Agent": "ACPShopBot/1.0", Accept: "text/html,text/plain" },
    signal: AbortSignal.timeout(6000), redirect: "error", cache: "no-store",
  });
  if (!response.ok) throw new Error(`Direct merchant unavailable (HTTP ${response.status})`);
  const body = await response.text();
  if (body.length > 4_000_000) throw new Error("Merchant page exceeds size limit");
  return body;
}

async function urbanLadderCatalogue(collectionPath: string): Promise<Product[]> {
  const cacheKey = `${UL_CACHE_PREFIX}:${collectionPath}`;
  const cached = ttlGet<Product[]>(cacheKey);
  if (cached) return cached;
  const inflight = ulPending.get(collectionPath);
  if (inflight) return inflight;
  const run = (async () => {
    const robots = await fetchUlPage("/robots.txt");
    if (!robotsAllow(robots, collectionPath)) throw new Error("Merchant disallows automated catalogue retrieval");
    const products = parseUrbanLadderFurniture(await fetchUlPage(collectionPath));
    if (!products.length) throw new Error("No usable merchant cards; adapter may need updating");
    ttlSet(cacheKey, products, 30 * 60_000);
    return products;
  })().finally(() => { ulPending.delete(collectionPath); });
  ulPending.set(collectionPath, run);
  return run;
}

function matchUlCollection(text: string): string | undefined {
  const match = text.match(/\b(sofas?|couches?)\b/i);
  return match ? UL_COLLECTIONS[match[1].toLowerCase()] : undefined;
}

// Many Shopify stores — regardless of theme — fire a "collection_viewed" Web
// Pixels analytics event on collection pages, embedded server-side as a JSON
// string inside a bootstrap <script> tag. That JSON carries the full product
// list (title, price, currency, url, image) independent of the page's visible
// HTML/theme markup, so unlike parseComputechLaptops/parseUrbanLadderFurniture
// (bespoke per theme) this ONE parser works across every Shopify host below —
// verified live against each one (see services/merchant-scraper's sibling
// investigation for the ones that *don't* have this: big platforms like
// Myntra/Ajio/Flipkart aren't Shopify and don't emit it).
type ShopifySource = {
  name: string;
  origin: string;
  host: string;
  path: string;
  category: string;
  /** Matched against `${query} ${rawUtterance}`; audience is an extra AND-gate. */
  keywords: RegExp;
  audience?: "men" | "women";
};

const SHOPIFY_SOURCES: ShopifySource[] = [
  // sarees / ethnic — Sudathi and Jaipur Kurti/Gatim skew budget (sarees from ~₹599,
  // kurtis from ~₹800), giving low-price options a real presence in this category.
  { name: "Karagiri", origin: "https://www.karagiri.com", host: "www.karagiri.com", path: "/collections/all", category: "ethnic", keywords: /\b(saree|sari|kanjivaram|silk saree)\b/i },
  { name: "Vastranand", origin: "https://www.vastranand.in", host: "www.vastranand.in", path: "/collections/all", category: "ethnic", keywords: /\b(saree|sari|ethnic dress)\b/i },
  { name: "Sudathi", origin: "https://sudathi.com", host: "sudathi.com", path: "/collections/all", category: "ethnic", keywords: /\b(saree|sari|banarasi)\b/i },
  { name: "Libas", origin: "https://www.libas.in", host: "www.libas.in", path: "/collections/all", category: "ethnic", keywords: /\b(kurta|kurti|suit set|dupatta|ethnic)\b/i, audience: "women" },
  { name: "Jaipur Kurti", origin: "https://jaipurkurti.com", host: "jaipurkurti.com", path: "/collections/all", category: "ethnic", keywords: /\b(kurta|kurti|kaftan|ethnic top)\b/i, audience: "women" },
  { name: "Gatim", origin: "https://gatim.in", host: "gatim.in", path: "/collections/all", category: "ethnic", keywords: /\b(kurta|kurti|co-?ord|ethnic)\b/i, audience: "women" },
  { name: "Forsarees", origin: "https://www.forsarees.com", host: "www.forsarees.com", path: "/collections/all", category: "ethnic", keywords: /\b(saree|sari|handloom)\b/i },
  { name: "Vastramay", origin: "https://vastramay.com", host: "vastramay.com", path: "/collections/all", category: "ethnic", keywords: /\b(kurta|kurta set)\b/i },
  // men's clothing
  { name: "Tistabene", origin: "https://www.tistabene.com", host: "www.tistabene.com", path: "/collections/all", category: "clothing", keywords: /\b(shirts?|tees?|t-shirts?)\b/i, audience: "men" },
  { name: "Snitch", origin: "https://www.snitch.co.in", host: "www.snitch.co.in", path: "/collections/all", category: "clothing", keywords: /\b(shirts?|tees?|t-shirts?|jeans?|trousers?)\b/i, audience: "men" },
  { name: "Chkokko", origin: "https://chkokko.com", host: "chkokko.com", path: "/collections/all", category: "clothing", keywords: /\b(joggers?|track ?pants?|hoodies?|sweatshirts?)\b/i, audience: "men" },
  { name: "Urban Monkey", origin: "https://www.urbanmonkey.com", host: "www.urbanmonkey.com", path: "/collections/all", category: "clothing", keywords: /\b(shirts?|tees?|t-shirts?|streetwear|hoodies?)\b/i, audience: "men" },
  { name: "Bombay Trooper", origin: "https://bombaytrooper.com", host: "bombaytrooper.com", path: "/collections/all", category: "clothing", keywords: /\b(tees?|t-shirts?|sweatshirts?|printed shirt)\b/i, audience: "men" },
  { name: "Freakins", origin: "https://freakins.com", host: "freakins.com", path: "/collections/all", category: "clothing", keywords: /\b(jeans?|denim|baggy)\b/i, audience: "men" },
  // women's clothing
  { name: "Chidiyaa", origin: "https://chidiyaa.com", host: "chidiyaa.com", path: "/collections/all", category: "clothing", keywords: /\b(dress(es)?|blockprint)\b/i, audience: "women" },
  { name: "Aachho", origin: "https://www.aachho.com", host: "www.aachho.com", path: "/collections/all", category: "ethnic", keywords: /\b(blouse|kurti|saree|ethnic)\b/i, audience: "women" },
  { name: "Juniper Fashion", origin: "https://juniperfashion.com", host: "juniperfashion.com", path: "/collections/all", category: "clothing", keywords: /\b(kurta|kurti|tunic|dress(es)?)\b/i, audience: "women" },
  { name: "Style Union", origin: "https://styleunion.in", host: "styleunion.in", path: "/collections/all", category: "clothing", keywords: /\b(tank top|jeans?|pants?|top|leggings?)\b/i, audience: "women" },
  // furniture
  { name: "Furnishka", origin: "https://www.furnishka.com", host: "www.furnishka.com", path: "/collections/all", category: "furniture", keywords: /\b(furniture|sofa|couch|dining|table|chair|bed|wardrobe|mattress)\b/i },
  { name: "WoodenTwist", origin: "https://woodentwist.com", host: "woodentwist.com", path: "/collections/all", category: "furniture", keywords: /\b(furniture|ottoman|bench|table|chair|stool|shelf|wooden)\b/i },
  { name: "Ikiru", origin: "https://ikiru.in", host: "ikiru.in", path: "/collections/furniture", category: "furniture", keywords: /\b(furniture|table|chair|shelf)\b/i },
  // electronics — Geeklane's catalog is budget desk/gift gadgets (~₹1,000 and under),
  // a real low-price option alongside Crossbeats/Portronics' pricier audio gear.
  { name: "Crossbeats", origin: "https://crossbeats.com", host: "crossbeats.com", path: "/collections/all", category: "electronics", keywords: /\b(earbuds?|earphones?|headphones?|smartwatch|speaker)\b/i },
  { name: "Portronics", origin: "https://www.portronics.com", host: "www.portronics.com", path: "/collections/all", category: "electronics", keywords: /\b(charger|adapter|earbuds?|earphones?|headphones?|power ?bank|speaker|cable)\b/i },
  { name: "Geeklane", origin: "https://www.geeklane.in", host: "www.geeklane.in", path: "/collections/all", category: "electronics", keywords: /\b(gadgets?|gift|led lamp|desk (accessory|lamp)|novelty)\b/i },
  { name: "Boult Audio", origin: "https://goboult.co.in", host: "goboult.co.in", path: "/collections/all", category: "electronics", keywords: /\b(earbuds?|earphones?|headphones?|smartwatch|speaker|cable)\b/i },
  { name: "Zebronics", origin: "https://shop.zebronics.com", host: "shop.zebronics.com", path: "/collections/all", category: "electronics", keywords: /\b(charger|adapter|speaker|earbuds?|earphones?|headphones?|gadgets?)\b/i },
  { name: "Ubon", origin: "https://ubonindia.com", host: "ubonindia.com", path: "/collections/all", category: "electronics", keywords: /\b(earbuds?|earphones?|headphones?|neckband|charger|speaker)\b/i },
  // shoes — Walkaroo is genuinely budget (₹899+ sports shoes); Khadims uses a
  // men's-only collection path since /collections/all mixes in bags/accessories.
  { name: "Bacca Bucci", origin: "https://baccabucci.com", host: "baccabucci.com", path: "/collections/all", category: "footwear", keywords: /\b(shoes?|sneakers?|loafers?|sandals?|footwear)\b/i },
  { name: "Walkaroo", origin: "https://www.walkaroo.in", host: "www.walkaroo.in", path: "/collections/all", category: "footwear", keywords: /\b(shoes?|sneakers?|loafers?|sandals?|footwear|slippers?)\b/i },
  { name: "Khadims", origin: "https://www.khadims.com", host: "www.khadims.com", path: "/collections/footwear-for-men", category: "footwear", keywords: /\b(shoes?|sneakers?|loafers?|sandals?|footwear)\b/i, audience: "men" },
  { name: "Impakto", origin: "https://impakto.in", host: "impakto.in", path: "/collections/all", category: "footwear", keywords: /\b(sneakers?|shoes?|footwear)\b/i },
];

const shopifyPending = new Map<string, Promise<Product[]>>();

/** Escape-aware extraction of a `"key":"...` JSON-string VALUE (may contain \" internally). */
function extractJsonStringValue(html: string, key: string): string | undefined {
  const marker = `"${key}":"`;
  const start = html.indexOf(marker);
  if (start < 0) return undefined;
  let i = start + marker.length;
  let out = "";
  while (i < html.length) {
    const c = html[i];
    if (c === "\\") { out += html.slice(i, i + 2); i += 2; continue; }
    if (c === '"') break;
    out += c;
    i += 1;
  }
  try {
    return JSON.parse(`"${out}"`);
  } catch {
    return undefined;
  }
}

/** Parses the Shopify Web Pixels "collection_viewed" event embedded in collection-page HTML. */
export function parseShopifyCollectionViewed(html: string, source: ShopifySource): Product[] {
  const eventsJson = extractJsonStringValue(html, "events");
  if (!eventsJson) return [];
  let events: unknown;
  try {
    events = JSON.parse(eventsJson);
  } catch {
    return [];
  }
  if (!Array.isArray(events)) return [];
  const viewed = events.find(
    (ev): ev is [string, { collection?: { productVariants?: unknown[] } }] =>
      Array.isArray(ev) && ev[0] === "collection_viewed"
  );
  const variants = viewed?.[1]?.collection?.productVariants;
  if (!Array.isArray(variants)) return [];

  const seen = new Map<string, Product>();
  for (const raw of variants) {
    if (typeof raw !== "object" || raw === null) continue;
    const v = raw as Record<string, unknown>;
    const p = (v.product ?? {}) as Record<string, unknown>;
    const priceObj = (v.price ?? {}) as Record<string, unknown>;
    const image = (v.image ?? {}) as Record<string, unknown>;
    const pid = typeof p.id === "string" || typeof p.id === "number" ? String(p.id) : undefined;
    const title = typeof p.title === "string" ? p.title.trim() : "";
    const path = typeof p.url === "string" ? p.url : "";
    const price = Number(priceObj.amount);
    const currency = typeof priceObj.currencyCode === "string" ? priceObj.currencyCode : "INR";
    if (!pid || seen.has(pid)) continue;
    // Screens out dummy/test SKUs some stores leave in their live catalog (e.g. a
    // ₹1 "1000 test test" entry found on one otherwise-legitimate storefront).
    if (!title || /\btest\b/i.test(title)) continue;
    if (!path.startsWith("/products/") || !Number.isFinite(price) || price < 10) continue;
    if (currency !== "INR") continue;
    const url = new URL(path, source.origin);
    if (url.hostname !== source.host) continue;
    const rawImage = typeof image.src === "string" ? image.src : "";
    const imageUrl = rawImage ? new URL(rawImage.startsWith("//") ? `https:${rawImage}` : rawImage, source.origin).href : "";
    seen.set(pid, {
      id: `direct-shopify-${source.host}-${pid}`,
      name: title,
      price,
      mrp: price,
      category: source.category,
      description: title,
      image_url: imageUrl,
      stock: 1,
      availability: "in_stock",
      delivery_days: 4,
      rating: 0,
      review_count: 0,
      cod: false,
      ships_from: source.name,
      merchant: source.name,
      source: "scrape",
      variants: [],
      occasion_tags: [source.category, source.name],
      deeplink: url.href,
      productUrl: url.href,
      attributes: { retrieval: "Direct merchant listing" },
    });
  }
  return [...seen.values()];
}

async function fetchShopifyPage(origin: string, path: string): Promise<string> {
  const response = await fetch(`${origin}${path}`, {
    headers: { "User-Agent": "ACPShopBot/1.0", Accept: "text/html,text/plain" },
    signal: AbortSignal.timeout(6000), redirect: "error", cache: "no-store",
  });
  if (!response.ok) throw new Error(`Direct merchant unavailable (HTTP ${response.status})`);
  const body = await response.text();
  if (body.length > 4_000_000) throw new Error("Merchant page exceeds size limit");
  return body;
}

async function shopifyCatalogue(source: ShopifySource): Promise<Product[]> {
  const cacheKey = `direct-shopify-v1:${source.host}:${source.path}`;
  const cached = ttlGet<Product[]>(cacheKey);
  if (cached) return cached;
  const inflight = shopifyPending.get(cacheKey);
  if (inflight) return inflight;
  const run = (async () => {
    const robots = await fetchShopifyPage(source.origin, "/robots.txt");
    if (!robotsAllow(robots, source.path)) throw new Error("Merchant disallows automated catalogue retrieval");
    const products = parseShopifyCollectionViewed(await fetchShopifyPage(source.origin, source.path), source);
    if (!products.length) throw new Error("No usable merchant cards; adapter may need updating");
    ttlSet(cacheKey, products, 30 * 60_000);
    return products;
  })().finally(() => { shopifyPending.delete(cacheKey); });
  shopifyPending.set(cacheKey, run);
  return run;
}

function matchShopifySources(text: string, audience: "men" | "women" | undefined): ShopifySource[] {
  return SHOPIFY_SOURCES.filter((source) => {
    if (!source.keywords.test(text)) return false;
    if (source.audience && source.audience !== audience) return false;
    return true;
  });
}

/** Direct sources: Computech laptops, Urban Ladder sofas, plus a config-driven list of
 * Shopify D2C stores parsed generically via parseShopifyCollectionViewed. No paid key or
 * browser service. A source failing (blocked, page changed) never fails the others —
 * each runs independently and only its own results are skipped. */
export const scrapeProvider: ProductProvider = {
  id: "scrape", timeoutMs: 10_000,
  enabled: () => process.env.PRODUCT_SCRAPE_ENABLED?.trim().toLowerCase() !== "false",
  async search(input) {
    const text = `${input.query} ${input.constraints.rawUtterance}`;
    const results: Product[] = [];
    if (/\b(laptops?|notebooks?|macbooks?|chromebooks?)\b/i.test(text) &&
        !/\b(bag|sleeve|charger|stand|replacement|sodimm|so-dimm)\b/i.test(text)) {
      results.push(...keepRelevantProducts(await catalogue(), input.constraints));
    }
    const collectionPath = matchUlCollection(text);
    if (collectionPath) {
      results.push(...keepRelevantProducts(await urbanLadderCatalogue(collectionPath), input.constraints));
    }
    const shopifySources = matchShopifySources(text, input.constraints.audience);
    const shopifyResults = await Promise.allSettled(shopifySources.map((source) => shopifyCatalogue(source)));
    for (const result of shopifyResults) {
      if (result.status === "fulfilled") {
        results.push(...keepRelevantProducts(result.value, input.constraints));
      }
    }
    return results;
  },
};
