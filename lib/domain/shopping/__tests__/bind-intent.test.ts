import { describe, it, expect } from "vitest";
import { bindProductsToIntent, intentFitScore } from "@/lib/domain/shopping/bind-intent";
import type { Product } from "@/lib/domain/product";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";

const mockShoe: Product = {
  id: "test-shoe",
  name: "Classic Oxford Shoe",
  category: "footwear",
  price: 3499,
  mrp: 4999,
  occasion_tags: ["formal", "interview", "office"],
  description: "Genuine leather oxford",
  image_url: "",
  stock: 10,
  delivery_days: 3,
  rating: 4.5,
  review_count: 1200,
  cod: true,
  ships_from: "India",
  variants: [],
  source: "local",
  merchant: "ACP Mart",
};

const mockKurti: Product = {
  id: "test-kurti",
  name: "Cotton Kurti for Women",
  category: "ethnic",
  price: 449,
  mrp: 799,
  occasion_tags: ["casual", "office"],
  description: "Straight cut cotton kurti",
  image_url: "",
  stock: 20,
  delivery_days: 2,
  rating: 4.2,
  review_count: 500,
  cod: true,
  ships_from: "India",
  variants: [],
  source: "local",
  merchant: "ACP Mart",
};

describe("bindProductsToIntent", () => {
  it("returns shoes when user asks for shoes, not kurtis", () => {
    const constraints: ConstraintSet = {
      rawUtterance: "formal shoes for interview",
      searchQuery: "formal shoes",
      category: "footwear",
      productNoun: "shoes",
      occasion: "interview",
    };
    const result = bindProductsToIntent([mockShoe, mockKurti], constraints);
    expect(result.every((p) => p.category === "footwear")).toBe(true);
    expect(result.some((p) => p.id === "test-kurti")).toBe(false);
  });

  it("filters by gender when audience is specified", () => {
    const constraints: ConstraintSet = {
      rawUtterance: "women's kurti",
      searchQuery: "women kurti",
      audience: "women",
      productNoun: "kurta",
      category: "ethnic",
    };
    const result = bindProductsToIntent([mockShoe, mockKurti], constraints);
    expect(result.some((p) => p.id === "test-kurti")).toBe(true);
  });
});

describe("intentFitScore", () => {
  it("scores higher for matching occasion", () => {
    const constraints: ConstraintSet = {
      rawUtterance: "interview shoes",
      searchQuery: "formal shoes",
      occasion: "interview",
      productNoun: "shoes",
      category: "footwear",
    };
    const scoreWithOccasion = intentFitScore(mockShoe, constraints);
    const scoreWithout = intentFitScore(mockShoe, {
      ...constraints,
      occasion: undefined,
    });
    expect(scoreWithOccasion).toBeGreaterThan(scoreWithout);
  });
});
