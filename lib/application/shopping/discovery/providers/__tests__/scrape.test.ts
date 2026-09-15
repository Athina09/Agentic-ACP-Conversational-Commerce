import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseComputechLaptops, parseShopifyCollectionViewed, parseUrbanLadderFurniture, robotsAllow, scrapeProvider } from "../scrape";
const card = (name: string, price: string, stock = "In Stock", path = "/product/laptop/") =>
  `<div class="group bg-white"><a href="${path}"><img src="/media/laptop.jpg"></a><h3>${name}</h3><span>₹${price}</span><span>₹99,999</span><span>${stock}</span></div>`;
const html = `<div id="product-grid-container">${card("Laptop 32GB RAM Windows 11", "65,000")}</div>`;
const ulCard = (name: string, dealPrice: string, mrp: string, path: string) =>
  `data-testid="plp-product-card"><img src="https://cdn.example.com/${path}.jpg"><a href="/product/${path}" data-testid="plp-product-card-title">${name}</a>` +
  `<span class="sr-only">Deal Price: ₹${dealPrice}</span><span class="sr-only">MRP: ₹${mrp}</span>`;
const ulHtml = ulCard("Vetra 3 Seater Leather Sofa", "89,999", "1,59,999", "vetra-3-seater-9227440");
beforeEach(() => (globalThis as { __ttlCache?: Map<string, unknown> }).__ttlCache?.clear());
afterEach(() => vi.unstubAllGlobals());
describe("direct merchant search", () => {
  it("extracts actual listing fields without invented ratings or delivery", () => {
    const [p] = parseComputechLaptops(html);
    expect(p).toMatchObject({ name: "Laptop 32GB RAM Windows 11", price: 65000, mrp: 99999,
      source: "scrape", rating: 0, delivery_days: 0, attributes: { ram: "32 GB", os: "Windows 11" } });
    expect(p.deeplink).toBe("https://computechstore.in/product/laptop/");
  });
  it("excludes unavailable and unpriced cards", () => {
    expect(parseComputechLaptops(`<div id="product-grid-container">${card("Laptop", "50000", "Out of stock")}${card("Laptop", "0")}</div>`)).toEqual([]);
  });
  it("does not accept unrelated pages as a catalogue", () => {
    expect(parseComputechLaptops('<h3>Laptop</h3><span>₹100</span>')).toEqual([]);
  });
  it("obeys robots query exclusions and specific user-agent rules", () => {
    const rules = "User-agent: *\nDisallow: /*?*\nDisallow: /checkout/";
    expect(robotsAllow(rules, "/product-category/laptop/")).toBe(true);
    expect(robotsAllow(rules, "/product-category/laptop/?page=2")).toBe(false);
    expect(robotsAllow("User-agent: *\nAllow: /\nUser-agent: ACPShopBot\nDisallow: /", "/product-category/laptop/")).toBe(false);
  });
  it("coalesces concurrent questions into one robots check and one catalogue fetch", async () => {
    const fetcher = vi.fn(async (url: string) => new Response(url.endsWith("robots.txt") ? "User-agent: *\nAllow: /" : html));
    vi.stubGlobal("fetch", fetcher);
    const input = { query: "laptop", constraints: { rawUtterance: "laptop", searchQuery: "laptop", productNoun: "laptop" } };
    const results = await Promise.all([scrapeProvider.search(input), scrapeProvider.search(input)]);
    expect(results[0]).toHaveLength(1);
    expect(fetcher).toHaveBeenCalledTimes(2);
    await scrapeProvider.search(input);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("does not fetch laptops for groceries or accessories", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    for (const query of ["milk", "laptop bag"]) {
      expect(await scrapeProvider.search({ query, constraints: { rawUtterance: query, searchQuery: query } })).toEqual([]);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("generic Shopify collection_viewed parser", () => {
  const source = {
    name: "Karagiri", origin: "https://www.karagiri.com", host: "www.karagiri.com",
    path: "/collections/all", category: "ethnic", keywords: /saree/i,
  };
  // Mirrors the real escaped-JSON-string-inside-a-JS-object shape Shopify's Web Pixels
  // boot script embeds server-side (verified live against karagiri.com, suta.in,
  // furnishka.com, portronics.com, and others — see scrape.ts's module comment).
  const shopifyHtml =
    '<script>window.boot({"events":"[[\\"page_viewed\\", {}], [\\"collection_viewed\\", {\\"collection\\": {\\"id\\": \\"c1\\", \\"title\\": \\"All\\", ' +
    '\\"productVariants\\": [{\\"price\\": {\\"amount\\": 5999.0, \\"currencyCode\\": \\"INR\\"}, \\"product\\": {\\"title\\": \\"Amber Yellow South Silk Saree\\", ' +
    '\\"id\\": \\"123\\", \\"url\\": \\"/products/amber-yellow-south-silk-saree\\", \\"vendor\\": \\"Karagiri\\"}, \\"id\\": \\"v1\\", ' +
    '\\"image\\": {\\"src\\": \\"//www.karagiri.com/cdn/shop/products/saree.jpg\\"}}, {\\"price\\": {\\"amount\\": 1.0, \\"currencyCode\\": \\"INR\\"}, ' +
    '\\"product\\": {\\"title\\": \\"1000 test test\\", \\"id\\": \\"999\\", \\"url\\": \\"/products/junk\\"}, \\"id\\": \\"v2\\", \\"image\\": {}}]}}]]"});</script>';

  it("extracts real products and screens out dummy/test SKUs", () => {
    const products = parseShopifyCollectionViewed(shopifyHtml, source);
    expect(products).toHaveLength(1);
    expect(products[0]).toMatchObject({
      name: "Amber Yellow South Silk Saree", price: 5999, category: "ethnic",
      merchant: "Karagiri", source: "scrape",
    });
    expect(products[0].deeplink).toBe("https://www.karagiri.com/products/amber-yellow-south-silk-saree");
    expect(products[0].image_url).toBe("https://www.karagiri.com/cdn/shop/products/saree.jpg");
  });

  it("returns nothing when the page has no collection_viewed event", () => {
    expect(parseShopifyCollectionViewed("<html><body>no analytics here</body></html>", source)).toEqual([]);
  });

  it("rejects a product URL on a different host than the source", () => {
    const crossHost = shopifyHtml.replace(
      "/products/amber-yellow-south-silk-saree",
      "https://evil.example.com/products/amber-yellow-south-silk-saree"
    );
    expect(parseShopifyCollectionViewed(crossHost, source)).toEqual([]);
  });
});

describe("urban ladder furniture", () => {
  it("extracts sofa cards from a collection page", () => {
    const [p] = parseUrbanLadderFurniture(ulHtml);
    expect(p).toMatchObject({
      name: "Vetra 3 Seater Leather Sofa", price: 89999, mrp: 159999,
      category: "furniture", source: "scrape", merchant: "Urban Ladder",
    });
    expect(p.deeplink).toBe("https://www.urbanladder.com/product/vetra-3-seater-9227440");
  });
  it("skips cards with no deal price", () => {
    const noPrice = `data-testid="plp-product-card"><a href="/product/x" data-testid="plp-product-card-title">Chair</a>`;
    expect(parseUrbanLadderFurniture(noPrice)).toEqual([]);
  });
  it("fetches the sofa-sets collection, not the disallowed search endpoint", async () => {
    const fetcher = vi.fn(async (url: string) =>
      new Response(url.endsWith("robots.txt") ? "User-agent: *\nDisallow: /products?q=" : ulHtml)
    );
    vi.stubGlobal("fetch", fetcher);
    const input = { query: "sofa", constraints: { rawUtterance: "sofa", searchQuery: "sofa" } };
    const results = await scrapeProvider.search(input);
    expect(results).toHaveLength(1);
    expect(fetcher.mock.calls.some(([url]) => String(url).includes("/collection/sofa-sets"))).toBe(true);
    expect(fetcher.mock.calls.some(([url]) => String(url).includes("/products?q="))).toBe(false);
  });
});
