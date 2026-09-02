import { describe, it, expect } from "vitest";
import { applyCatalogQueryOverride, filterByDelivery, pickLivePool } from "@/lib/application/shopping/discover-pool";
import type { Product } from "@/lib/domain/product";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";

const milkAsk: ConstraintSet = {
  rawUtterance: "amul milk",
  searchQuery: "amul milk",
  productNoun: "milk",
  brand: "amul",
  category: "grocery",
};

const localMilk: Product = {
  id: "p-amul-taaza",
  name: "Amul Taaza Toned Milk 500 ml",
  category: "grocery",
  price: 29,
  mrp: 32,
  occasion_tags: ["grocery"],
  description: "Amul Taaza homogenised toned milk pouch.",
  image_url: "",
  stock: 80,
  delivery_days: 1,
  rating: 4.5,
  review_count: 5200,
  cod: true,
  ships_from: "Bengaluru",
  brand: "Amul",
  merchant: "ACP Mart India",
  variants: [],
  source: "local",
};

describe("pickLivePool", () => {
  it("uses local grocery when that is the only relevant match", () => {
    const pool = pickLivePool([localMilk], milkAsk);
    expect(pool.map((row) => row.id)).toEqual(["p-amul-taaza"]);
  });

  it("keeps quick commerce milk when present", () => {
    const live: Product = {
      ...localMilk,
      id: "qc-blinkit-amul",
      source: "quickcommerce",
      merchant: "BlinkIt",
    };
    const pool = pickLivePool([localMilk, live], milkAsk);
    expect(pool.map((row) => row.id)).toEqual(["qc-blinkit-amul"]);
  });

  it("does not dump local ACP Mart apparel for a laptop ask", () => {
    const shirt: Product = {
      ...localMilk,
      id: "p-shirt",
      name: "Men's Formal Cotton Shirt",
      category: "clothing",
      price: 999,
      source: "local",
      merchant: "ACP Mart India",
    };
    const pool = pickLivePool([shirt], {
      rawUtterance: "recommend me a good laptop based on my needs",
      searchQuery: "laptop",
      productNoun: "laptop",
      category: "electronics",
    });
    expect(pool).toEqual([]);
  });
});

describe("filterByDelivery", () => {
  it("keeps listings when nothing can make the asked window", () => {
    const twoDay: Product = { ...localMilk, id: "p-saree", delivery_days: 2, name: "Chiffon Saree" };
    const kept = filterByDelivery([twoDay], "party tomorrow", {
      rawUtterance: "chiffon saree tomorrow",
      searchQuery: "chiffon saree",
      productNoun: "saree",
      category: "ethnic",
      maxDeliveryDays: 1,
    });
    expect(kept.map((row) => row.id)).toEqual(["p-saree"]);
  });
});

describe("applyCatalogQueryOverride", () => {
  it("does not keep the branded query on a nearby-style retry", () => {
    const next: ConstraintSet = {
      rawUtterance: "Recommend a nearby style",
      searchQuery: "style",
      productNoun: "milk",
      brand: "amul",
      category: "grocery",
    };
    const merged = applyCatalogQueryOverride(next, "Recommend a nearby style", "milk", milkAsk);
    expect(merged.searchQuery).toBe("milk");
    expect(merged.brand).toBeUndefined();
  });

  it("reduces a raw store phrase to keywords for the upstream query", () => {
    const next: ConstraintSet = {
      rawUtterance: "milk from blinkit show me",
      searchQuery: "milk",
      productNoun: "milk",
      category: "grocery",
      preferredMerchant: "BlinkIt",
    };
    const merged = applyCatalogQueryOverride(
      next,
      "milk from blinkit show me",
      "milk from blinkit show me",
      undefined
    );
    expect(merged.searchQuery).toBe("milk");
  });

  it("falls back to the raw phrase when cleaning would empty it", () => {
    const next: ConstraintSet = {
      rawUtterance: "faster from blinkit",
      searchQuery: "",
      category: "grocery",
    };
    const merged = applyCatalogQueryOverride(
      next,
      "faster from blinkit",
      "milk",
      milkAsk
    );
    expect(merged.searchQuery).toBe("amul milk");
  });

  it("does not overwrite search query with previous thread context when user asks for a new product category", () => {
    const previousKurti: ConstraintSet = {
      rawUtterance: "women cotton kurti",
      searchQuery: "women cotton kurti",
      productNoun: "kurta",
      category: "ethnic",
    };
    const necklaceAsk: ConstraintSet = {
      rawUtterance: "recommend me a necklace under 3000",
      searchQuery: "necklace",
      productNoun: "necklace",
      category: "jewellery",
      maxPrice: 3000,
    };
    const merged = applyCatalogQueryOverride(
      necklaceAsk,
      "recommend me a necklace under 3000",
      "necklace under 3000",
      previousKurti
    );
    expect(merged.searchQuery).toBe("necklace");
    expect(merged.productNoun).toBe("necklace");
    expect(merged.category).toBe("jewellery");
  });
});
