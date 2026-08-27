import { describe, it, expect } from "vitest";
import { recommendFollowUps, recommendReply } from "@/lib/domain/shopping/recommend";
import type { Candidate } from "@/lib/domain/shopping/candidates";
import { shoppableCandidates } from "@/lib/domain/shopping/shoppable";
import type { Product } from "@/lib/domain/product";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";

const constraints: ConstraintSet = {
  rawUtterance: "amul milk",
  searchQuery: "amul milk",
  productNoun: "milk",
  brand: "amul",
  category: "grocery",
};

function candidate(overrides: Partial<Product> = {}): Candidate {
  return {
    product: {
      id: "p-amul-gold",
      name: "Amul Gold Full Cream Milk 500 ml",
      category: "grocery",
      price: 33,
      mrp: 36,
      occasion_tags: ["grocery"],
      description: "Full cream pouch",
      image_url: "",
      stock: 10,
      delivery_days: 1,
      rating: 4.6,
      review_count: 100,
      cod: true,
      ships_from: "Bengaluru",
      variants: [],
      source: "local",
      brand: "Amul",
      merchant: "ACP Mart",
      ...overrides,
    },
    score: 10,
    reasoning: "Matches milk",
    suitsYou: true,
    suitWhy: "Usual Gold pouch",
  };
}

describe("recommend with local grocery fallback", () => {
  it("opens with a short intro for grocery picks", () => {
    const shop = [candidate()];
    expect(shoppableCandidates(shop)).toHaveLength(1);
    expect(recommendReply(constraints, shop)).toMatch(/quick grocery picks|solid picks|Amul Gold/i);
    expect(recommendReply(constraints, shop)).not.toMatch(/Nothing purchasable/);
  });

  it("offers a brand-widening chip when nothing matched", () => {
    expect(recommendFollowUps(constraints, [])).toContain("Show any milk");
  });

  it("uses refine chips for live results", () => {
    const chips = recommendFollowUps(
      { ...constraints, occasion: "interview", productNoun: "shoes", searchQuery: "interview shoes" },
      [candidate({ name: "Black Leather Formal Loafers", category: "footwear", price: 1999 })]
    );
    expect(chips.some((chip) => /loafer|oxford|black|under/i.test(chip))).toBe(true);
    expect(chips.some((chip) => /i'll take|yes, pay/i.test(chip))).toBe(false);
  });
});
