import { describe, it, expect } from "vitest";
import { catalogAsk } from "@/lib/application/chat/catalog-ask";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";

const previous: ConstraintSet = {
  rawUtterance: "amul milk",
  searchQuery: "amul milk",
  productNoun: "milk",
  brand: "amul",
  category: "grocery",
};

describe("catalogAsk", () => {
  it("keeps the branded query on cheaper", () => {
    expect(catalogAsk("Recommend something cheaper", undefined, [], undefined, previous)).toBe(
      "amul milk"
    );
  });

  it("widens nearby-style and recommend-again to the product noun", () => {
    expect(catalogAsk("Recommend a nearby style", undefined, [], undefined, previous)).toBe("milk");
    expect(catalogAsk("Recommend again", undefined, [], undefined, previous)).toBe("milk");
    expect(catalogAsk("recommend me da", undefined, [], undefined, previous)).toBe("milk");
  });

  it("does not reuse kurtis when the shopper types a new phone query", () => {
    const kurtis: ConstraintSet = {
      rawUtterance: "women cotton kurti",
      searchQuery: "women cotton kurti",
      productNoun: "kurta",
      category: "ethnic",
    };
    expect(catalogAsk("iohones 17 pro max", undefined, [], undefined, kurtis).toLowerCase()).toMatch(
      /iphone|iohone/
    );
  });
});
