import { describe, expect, it, vi, beforeEach } from "vitest";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { Product } from "@/lib/domain/product";

vi.mock("@/lib/infrastructure/merchants/quickcommerce", () => ({
  quickCommerceConfigured: vi.fn(),
  searchQuickCommerceCatalog: vi.fn(),
}));

vi.mock("@/lib/infrastructure/merchants/dummyjson", () => ({
  merchantSearchTerms: vi.fn().mockReturnValue({ query: "saree", categories: ["womens-dresses"] }),
  fetchDummyJsonProducts: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/infrastructure/merchants/amazon", () => ({
  amazonCreatorsConfigured: () => false,
  searchAmazonCatalog: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/infrastructure/merchants/bigcommerce", () => ({
  bigCommerceConfigured: () => false,
  searchBigCommerceCatalog: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/lib/infrastructure/llm/keys", () => ({
  hasServerLlmKey: () => false,
}));

const webSearch = vi.hoisted(() => ({
  enabled: vi.fn(() => false),
  search: vi.fn().mockResolvedValue([] as Product[]),
}));

vi.mock("@/lib/application/shopping/discovery/providers/websearch", () => ({
  webSearchProvider: {
    id: "websearch",
    timeoutMs: 10_000,
    enabled: () => webSearch.enabled(),
    search: (input: { query: string }) => webSearch.search(input),
  },
}));

// scrapeProvider hits real merchant sites (direct fetch + Shopify collection scraping) —
// never let it make live network calls from a unit test; these tests only care about
// how searchMerchantCatalog blends quickcommerce/websearch/local, not scrape's own logic
// (which has its own coverage in scrape.test.ts).
vi.mock("@/lib/application/shopping/discovery/providers/scrape", () => ({
  scrapeProvider: {
    id: "scrape",
    timeoutMs: 10_000,
    enabled: () => false,
    search: vi.fn().mockResolvedValue([]),
  },
}));

import { searchMerchantCatalog } from "@/lib/application/shopping/search-catalog";
import { cacheClear } from "@/lib/application/shopping/discovery/cache";
import {
  quickCommerceConfigured,
  searchQuickCommerceCatalog,
} from "@/lib/infrastructure/merchants/quickcommerce";
import { fetchDummyJsonProducts } from "@/lib/infrastructure/merchants/dummyjson";

const sareeAsk: ConstraintSet = {
  rawUtterance: "want a saree for my birthday",
  searchQuery: "women saree",
  productNoun: "saree",
  audience: "women",
  category: "ethnic",
};

const liveSaree: Product = {
  id: "qc-myntra-1",
  name: "Women Banarasi Silk Saree",
  category: "ethnic",
  price: 2499,
  mrp: 3999,
  occasion_tags: ["ethnic"],
  description: "Silk saree",
  image_url: "https://example.com/saree.jpg",
  stock: 5,
  delivery_days: 2,
  rating: 4.4,
  review_count: 120,
  cod: true,
  ships_from: "Bengaluru",
  brand: "Kalini",
  merchant: "Myntra",
  variants: [],
  source: "quickcommerce",
};

describe("searchMerchantCatalog multi-source", () => {
  beforeEach(() => {
    cacheClear();
    vi.mocked(quickCommerceConfigured).mockReturnValue(true);
    vi.mocked(searchQuickCommerceCatalog).mockReset();
    vi.mocked(fetchDummyJsonProducts).mockReset();
    vi.mocked(fetchDummyJsonProducts).mockResolvedValue([]);
    webSearch.enabled.mockReturnValue(false);
    webSearch.search.mockReset();
    webSearch.search.mockResolvedValue([]);
  });

  it("returns live QC hits and can mix other providers", async () => {
    vi.mocked(searchQuickCommerceCatalog).mockResolvedValue([liveSaree]);
    const { products, meta } = await searchMerchantCatalog(sareeAsk);
    expect(products.some((row) => row.id === liveSaree.id)).toBe(true);
    expect(meta.usedQuickCommerce).toBe(true);
    expect(meta.usedAmazon).toBe(false);
  });

  it("searches Quick Commerce and SERP together and keeps both", async () => {
    const serpSaree: Product = {
      ...liveSaree,
      id: "web-saree-1",
      name: "Kanjivaram Silk Saree",
      merchant: "Amazon",
      source: "websearch",
    };
    vi.mocked(searchQuickCommerceCatalog).mockResolvedValue([liveSaree]);
    webSearch.enabled.mockReturnValue(true);
    webSearch.search.mockResolvedValue([serpSaree]);
    const { products, meta } = await searchMerchantCatalog(sareeAsk);
    expect(products.some((row) => row.id === liveSaree.id)).toBe(true);
    expect(products.some((row) => row.id === serpSaree.id)).toBe(true);
    expect(meta.usedQuickCommerce).toBe(true);
    expect(meta.usedWebSearch).toBe(true);
    expect(webSearch.search).toHaveBeenCalled();
  });

  it("does not fill ACP Mart when Quick Commerce is configured but empty", async () => {
    vi.mocked(searchQuickCommerceCatalog).mockResolvedValue([]);
    const { products, meta } = await searchMerchantCatalog(sareeAsk);
    expect(products).toEqual([]);
    expect(meta.usedLocal).toBe(false);
  });

  it("falls back to local catalog when QC is not configured and others miss", async () => {
    vi.mocked(quickCommerceConfigured).mockReturnValue(false);
    const { products, meta } = await searchMerchantCatalog(sareeAsk);
    expect(products.length).toBeGreaterThan(0);
    expect(meta.usedLocal).toBe(true);
    expect(meta.quickCommerceConfigured).toBe(false);
    expect(searchQuickCommerceCatalog).not.toHaveBeenCalled();
  });

  it("keeps top-platform QC listings when mixed with unknown shops", async () => {
    const unknownSaree: Product = {
      ...liveSaree,
      id: "qc-unknown-1",
      merchant: "UnapprovedShop",
    };
    vi.mocked(searchQuickCommerceCatalog).mockResolvedValue([liveSaree, unknownSaree]);
    const { products } = await searchMerchantCatalog(sareeAsk);
    expect(products.some((row) => row.id === liveSaree.id)).toBe(true);
    expect(products.some((row) => row.id === unknownSaree.id)).toBe(false);
  });
});
