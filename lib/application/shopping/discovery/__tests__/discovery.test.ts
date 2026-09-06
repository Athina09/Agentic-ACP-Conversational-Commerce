import { describe, expect, it } from "vitest";
import { parseIntentHeuristic, parseBudget } from "@/lib/domain/shopping/intent";
import { extractSearchQuery } from "@/lib/domain/shopping/search-query";
import { parseRequestedCount, parseColors, parseExcludedBrands } from "@/lib/domain/shopping/intent-extras";
import { deduplicateProducts } from "@/lib/application/shopping/discovery/deduplicator";
import { filterDiscoveredProducts } from "@/lib/application/shopping/discovery/filter";
import { extractSnippetPrice } from "@/lib/application/shopping/discovery/providers/websearch";
import { shopCandidateLimit } from "@/lib/domain/shopping/candidates";
import type { Product } from "@/lib/domain/product";

function shoe(partial: Partial<Product>): Product {
  return {
    id: "p-1",
    name: "Black Campus Sneakers",
    category: "footwear",
    price: 2499,
    mrp: 3999,
    occasion_tags: ["college", "casual"],
    description: "Black sneakers for college",
    image_url: "",
    stock: 8,
    delivery_days: 3,
    rating: 4.5,
    review_count: 210,
    cod: true,
    ships_from: "India",
    brand: "Campus",
    merchant: "Myntra",
    variants: [{ type: "color", options: ["Black"] }],
    source: "dummyjson",
    ...partial,
  };
}

describe("top-N intent", () => {
  it("cleans a chatty furniture ask into a catalog query", () => {
    expect(extractSearchQuery("suggest good sort of furniture for mwe")).toBe("furniture");
    const intent = parseIntentHeuristic("suggest good sort of furniture for mwe");
    expect(intent.productNoun).toBe("furniture");
    expect(intent.category).toBe("home");
    expect(intent.searchQuery).toMatch(/furniture/);
  });

  it("reads converse hsoes as converse shoes", () => {
    const intent = parseIntentHeuristic("i wanna buy good converse hsoes");
    expect(intent.productNoun).toBe("shoes");
    expect(intent.brand).toBe("converse");
    expect(intent.searchQuery.toLowerCase()).toMatch(/converse/);
    expect(intent.searchQuery.toLowerCase()).toMatch(/shoe/);
    expect(intent.category).toBe("footwear");
  });

  it("reads bluetooth earphones as earbuds, not leftover fashion", () => {
    const intent = parseIntentHeuristic("top 10 bluetooth earphones under 2000");
    expect(intent.productNoun).toBe("earbuds");
    expect(intent.searchQuery).toMatch(/bluetooth/);
    expect(intent.searchQuery).toMatch(/earphone|earbud/);
    expect(intent.maxPrice).toBe(2000);
    expect(intent.category).toBe("electronics");
  });

  it("reads top 10 and a budget cap", () => {
    const intent = parseIntentHeuristic("Top 10 black shoes under ₹3000");
    expect(intent.requestedCount).toBe(10);
    expect(intent.maxPrice).toBe(3000);
    expect(intent.colors).toEqual(["black"]);
    expect(shopCandidateLimit(intent)).toBe(10);
  });

  it("understands Tanglish college shoes under 3k", () => {
    const intent = parseIntentHeuristic("enakku college ku black shoes venum 3k kulla");
    expect(intent.productNoun).toBe("shoes");
    expect(intent.maxPrice).toBe(3000);
    expect(intent.colors).toContain("black");
    expect(intent.persona).toBe("college");
  });

  it("parses Hindi-style budget", () => {
    expect(parseBudget("mujhe under 2000 ke best shoes chahiye")?.maxPrice).toBe(2000);
  });

  it("parses Not Nike", () => {
    expect(parseExcludedBrands("Not Nike")).toContain("nike");
    expect(parseRequestedCount("Give me top 10 shoes")).toBe(10);
    expect(parseColors("only black")).toEqual(["black"]);
  });
});

describe("dedupe and filter", () => {
  it("drops duplicate URLs", () => {
    const a = shoe({ id: "a", deeplink: "https://shop.example/p/1" });
    const b = shoe({ id: "b", deeplink: "https://shop.example/p/1", source: "websearch" });
    expect(deduplicateProducts([a, b])).toHaveLength(1);
  });

  it("reads a real snippet price but ignores budget phrasing", () => {
    // "under / upto ₹X" is the shopper's ceiling, not the item price.
    expect(extractSnippetPrice("Buy Sofa Sets under ₹50,000 online with upto 60% off")).toBe(0);
    expect(extractSnippetPrice("Sofa sets starting at ₹9,999")).toBe(0);
    // A genuine price stays.
    expect(extractSnippetPrice("Fancy Sofa Set at ₹ 50000/set")).toBe(50000);
    expect(extractSnippetPrice("Apple iPhone 15 (Black, 128 GB) — ₹47,999")).toBe(47999);
    // A range collapses to its from-price.
    expect(extractSnippetPrice("Recliners ₹18,499 – ₹42,000")).toBe(18499);
  });

  it("filters over-budget and excluded brands", () => {
    const kept = filterDiscoveredProducts(
      [
        shoe({ id: "ok", price: 1999, name: "Black running shoes" }),
        shoe({ id: "dear", price: 4999, name: "Black running shoes" }),
        shoe({ id: "nike", price: 2499, brand: "Nike", name: "Nike black shoes" }),
      ],
      {
        rawUtterance: "black shoes under 3000 not nike",
        searchQuery: "black shoes",
        maxPrice: 3000,
        priceIntent: "cap",
        colors: ["black"],
        excludedBrands: ["nike"],
      }
    );
    expect(kept.map((row) => row.id)).toEqual(["ok"]);
  });
});
