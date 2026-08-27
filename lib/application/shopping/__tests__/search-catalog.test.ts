import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { Product } from "@/lib/domain/product";

vi.mock("@/lib/infrastructure/merchants/quickcommerce", () => ({
  quickCommerceConfigured: vi.fn(),
  searchQuickCommerceCatalog: vi.fn(),
}));

vi.mock("@/lib/infrastructure/llm/keys", () => ({
  hasServerLlmKey: () => false,
}));

import { searchMerchantCatalog } from "@/lib/application/shopping/search-catalog";
import {
  quickCommerceConfigured,
  searchQuickCommerceCatalog,
} from "@/lib/infrastructure/merchants/quickcommerce";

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

describe("searchMerchantCatalog Quick Commerce only", () => {
  beforeEach(() => {
    vi.mocked(quickCommerceConfigured).mockReturnValue(true);
    vi.mocked(searchQuickCommerceCatalog).mockReset();
  });

  it("returns live QC hits and never fills from local catalog", async () => {
    vi.mocked(searchQuickCommerceCatalog).mockResolvedValue([liveSaree]);
    const { products, meta } = await searchMerchantCatalog(sareeAsk);
    expect(products).toEqual([liveSaree]);
    expect(meta.usedQuickCommerce).toBe(true);
    expect(meta.usedLocal).toBe(false);
    expect(meta.usedAmazon).toBe(false);
    expect(meta.usedDummyJson).toBe(false);
    expect(meta.usedBigCommerce).toBe(false);
  });

  it("returns empty when live fashion search misses — no local saree fallback", async () => {
    vi.mocked(searchQuickCommerceCatalog).mockResolvedValue([]);
    const { products, meta } = await searchMerchantCatalog(sareeAsk);
    expect(products).toEqual([]);
    expect(meta.usedLocal).toBe(false);
    expect(meta.usedQuickCommerce).toBe(false);
  });

  it("returns empty when QC is not configured", async () => {
    vi.mocked(quickCommerceConfigured).mockReturnValue(false);
    const { products, meta } = await searchMerchantCatalog(sareeAsk);
    expect(products).toEqual([]);
    expect(meta.quickCommerceConfigured).toBe(false);
    expect(searchQuickCommerceCatalog).not.toHaveBeenCalled();
  });
});
