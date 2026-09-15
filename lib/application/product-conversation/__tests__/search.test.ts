import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Product } from "@/lib/domain/product";

const searchMerchantCatalog = vi.fn();
vi.mock("@/lib/application/shopping/search-catalog", () => ({
  searchMerchantCatalog: (...args: unknown[]) => searchMerchantCatalog(...args),
}));

import { runProductSearch } from "@/lib/application/product-conversation/search";
import { createSession } from "@/lib/domain/product-conversation/session";

function product(partial: Partial<Product>): Product {
  return {
    id: "p1",
    name: "Black Running Shoes",
    category: "footwear",
    price: 2499,
    mrp: 3999,
    occasion_tags: [],
    description: "Lightweight running shoes",
    image_url: "https://img.example/1.jpg",
    stock: 10,
    delivery_days: 2,
    rating: 4.4,
    review_count: 1200,
    cod: true,
    ships_from: "India",
    merchant: "Amazon",
    brand: "Nike",
    variants: [],
    source: "amazon",
    deeplink: "https://amazon.example/p/1",
    ...partial,
  };
}

function shoeSession() {
  const s = createSession({
    query: "running shoes",
    country: "IN",
    currency: "INR",
    category: "shoes",
    normalizedProductName: "running shoes",
    attributes: { shoeType: "running", targetUser: "men", size: "UK 9", budget: { min: 0, max: 3000, currency: "INR" } },
  });
  return { ...s, readyToSearch: true, searchQueries: ["mens running shoes uk 9 under 3000 india"] };
}

beforeEach(() => {
  searchMerchantCatalog.mockReset();
  // The search outcome is briefly TTL-cached in a module global; clear it so each
  // test starts cold.
  (globalThis as { __ttlCache?: Map<string, unknown> }).__ttlCache?.clear();
});

describe("runProductSearch", () => {
  it("does not blame preferences when live providers are unavailable", async () => {
    searchMerchantCatalog.mockResolvedValue({ products: [], meta: {
      merchants: [{ name: "quickcommerce", ok: false, error: "HTTP 402" }],
    } });
    const result = await runProductSearch(shoeSession());
    expect(result.products).toEqual([]);
    expect(result.relaxSuggestions).toEqual([]);
    expect(result.diagnostics.providerNotes).toContainEqual({ name: "quickcommerce", reason: "HTTP 402" });
  });

  it("retrieves laptops with short queries even when every model query is over-specific", async () => {
    const session = {
      ...createSession({
        query: "Suggest a laptop for programming under ₹70,000",
        country: "IN",
        currency: "INR",
        category: "laptop",
        normalizedProductName: "laptop",
        attributes: {
          primaryUsage: "programming", os: "linux", ram: "32gb",
          budget: { min: 0, max: 70000, currency: "INR" },
        },
      }),
      searchQueries: Array.from({ length: 5 }, (_, i) => `linux programming laptop under 70000 india option ${i}`),
    };
    searchMerchantCatalog.mockImplementation(async (constraints) => ({
      products: constraints.searchQuery === "laptop 32 GB" ? [product({
        id: "laptop", name: "Laptop 32 GB RAM Linux", category: "electronics",
        price: 65000, deeplink: "https://shop.example/laptop",
      })] : [],
      meta: {},
    }));
    const outcome = await runProductSearch(session);
    expect(outcome.products.map((row) => row.product.id)).toEqual(["laptop"]);
    expect(outcome.queries).toContain("laptop 32 GB");
    expect(outcome.queries).toContain("laptop");
    expect(outcome.queries.length).toBeLessThanOrEqual(5);
    expect(session.attributes.os).toBe("linux");
    expect(session.attributes.ram).toBe("32gb");
    expect(session.attributes.budget).toEqual({ min: 0, max: 70000, currency: "INR" });
  });

  it("scenario 14: groups the same product from two stores into one with multiple offers", async () => {
    searchMerchantCatalog.mockResolvedValue({
      products: [
        product({ id: "a", merchant: "Amazon", price: 2499, deeplink: "https://shop.example/p/1" }),
        product({ id: "b", merchant: "Flipkart", price: 2399, deeplink: "https://shop.example/p/1", source: "websearch" }),
      ],
      meta: {},
    });
    const outcome = await runProductSearch(shoeSession());
    expect(outcome.products).toHaveLength(1);
    expect(outcome.products[0].product.offers.length).toBeGreaterThanOrEqual(2);
    expect(outcome.products[0].product.price).toBe(2399); // cheapest offer wins
  });

  it("scenario 15: ranks a well-reviewed in-budget match above a thin-review one", async () => {
    searchMerchantCatalog.mockResolvedValue({
      products: [
        product({ id: "weak", name: "Running Shoes A", rating: 5, review_count: 2, price: 2999, deeplink: "https://x/a" }),
        product({ id: "strong", name: "Running Shoes B", rating: 4.6, review_count: 5000, price: 2599, deeplink: "https://x/b" }),
      ],
      meta: {},
    });
    const outcome = await runProductSearch(shoeSession());
    expect(outcome.products[0].product.id).toBe("strong");
    expect(outcome.products[0].labels).toContain("Best overall");
  });

  it("passes a shopper-named store to the catalog as preferredMerchant", async () => {
    searchMerchantCatalog.mockResolvedValue({
      products: [product({ id: "pf", merchant: "Pepperfry", price: 2599, deeplink: "https://x/pf" })],
      meta: {},
    });
    const session = {
      ...createSession({
        query: "sofa from pepperfry",
        country: "IN",
        currency: "INR",
        category: "furniture",
        normalizedProductName: "sofa",
        attributes: { furnitureType: "sofa" },
      }),
      readyToSearch: true,
      searchQueries: ["3 seater sofa india"],
    };
    await runProductSearch(session);
    expect(searchMerchantCatalog).toHaveBeenCalled();
    const passed = searchMerchantCatalog.mock.calls[0][0] as { preferredMerchant?: string };
    expect(passed.preferredMerchant?.toLowerCase()).toBe("pepperfry");
  });

  it("keeps an over-budget match rather than returning an empty page", async () => {
    // ₹8,000 shoe against a ₹3,000 budget: budget is a ranking preference in
    // guided search, not a hard gate, so the shopper still sees the option.
    searchMerchantCatalog.mockResolvedValue({
      products: [product({ id: "dear", price: 8000, deeplink: "https://x/dear" })],
      meta: {},
    });
    const outcome = await runProductSearch(shoeSession());
    expect(outcome.products.map((p) => p.product.id)).toContain("dear");
  });

  it("scenario 16: a genuinely empty result explains which filters to relax", async () => {
    searchMerchantCatalog.mockResolvedValue({
      products: [product({ id: "gone", price: 2200, stock: 0, deeplink: "https://x/gone" })],
      meta: {},
    });
    const outcome = await runProductSearch(shoeSession());
    expect(outcome.products).toHaveLength(0);
    expect(outcome.relaxSuggestions.length).toBeGreaterThan(0);
  });

  it("scenario 13: a query that throws is isolated, others still return", async () => {
    const session = { ...shoeSession(), searchQueries: ["q one", "q two"] };
    searchMerchantCatalog
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce({ products: [product({ id: "ok", price: 2200, deeplink: "https://x/ok" })], meta: {} });
    const outcome = await runProductSearch(session);
    expect(outcome.products).toHaveLength(1);
    expect(outcome.diagnostics.perQuery.some((q) => !q.ok)).toBe(true);
    expect(outcome.diagnostics.perQuery.some((q) => q.ok)).toBe(true);
  });

  it("shows out-of-band items too, but ranks the in-band match first", async () => {
    const phoneSession = {
      ...createSession({
        query: "phone",
        country: "IN",
        currency: "INR",
        category: "phone",
        normalizedProductName: "smartphone",
        attributes: { primaryUsage: "photography", budget: { min: 15000, max: 30000, currency: "INR" } },
      }),
      readyToSearch: true,
      searchQueries: ["smartphone under 30000 india"],
    };
    searchMerchantCatalog.mockResolvedValue({
      products: [
        product({ id: "case", name: "Phone Back Cover", category: "electronics", price: 1500, rating: 4, review_count: 40, deeplink: "https://x/case" }),
        product({ id: "cheap", name: "Budget Phone", category: "electronics", price: 9000, rating: 4, review_count: 40, deeplink: "https://x/cheap" }),
        product({ id: "inband", name: "Camera Phone Pro", category: "electronics", price: 24000, rating: 4.3, review_count: 800, deeplink: "https://x/inband" }),
      ],
      meta: {},
    });
    const outcome = await runProductSearch(phoneSession);
    const ids = outcome.products.map((p) => p.product.id);
    expect(ids).toContain("inband");
    expect(ids).toContain("cheap"); // out-of-band items are no longer hidden
    expect(outcome.products[0].product.id).toBe("inband"); // in-band still ranked first
  });

  it("scenario 17: try-on eligibility is set for fashion results", async () => {
    const sareeSession = {
      ...createSession({
        query: "wedding saree",
        country: "IN",
        currency: "INR",
        category: "saree",
        normalizedProductName: "silk saree",
        attributes: { occasion: "wedding", material: "silk", budget: { min: 0, max: 5000, currency: "INR" } },
      }),
      readyToSearch: true,
      searchQueries: ["wedding silk saree under 5000 india"],
    };
    searchMerchantCatalog.mockResolvedValue({
      products: [
        product({
          id: "s1",
          name: "Kanjivaram Silk Saree",
          category: "ethnic",
          price: 4200,
          deeplink: "https://x/s1",
        }),
      ],
      meta: {},
    });
    const outcome = await runProductSearch(sareeSession);
    expect(outcome.products[0].tryOnEligible).toBe(true);
  });
});
