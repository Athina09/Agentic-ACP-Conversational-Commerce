import { describe, it, expect } from "vitest";
import { applyCatalogQueryOverride, pickLivePool } from "@/lib/application/shopping/discover-pool";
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
  it("falls back to local grocery when quick commerce is empty", () => {
    const pool = pickLivePool([localMilk], milkAsk);
    expect(pool.map((row) => row.id)).toEqual(["p-amul-taaza"]);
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
});
