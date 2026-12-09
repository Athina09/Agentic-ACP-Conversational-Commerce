import { describe, expect, it, vi } from "vitest";
import { isBundleRequest, parseBundleIntent } from "@/lib/agent/bundle-intent";
import { composeBundle } from "@/lib/agent/compose-bundle";

// Keep this test offline and deterministic: without the mock, composeBundle calls real
// product providers over the network, which timed out in CI (5s limit). An empty result
// makes composeBundle fall back to the local catalog, so the composition logic is still tested.
vi.mock("@/lib/application/shopping/search-catalog", () => ({
  searchMerchantCatalog: vi.fn(async () => ({ products: [], meta: {} })),
}));

describe("Bundle Intent Parsing", () => {
  it("detects bundle requests with occasion and budget", () => {
    const utterance = "I need a complete interview outfit under ₹5000";
    expect(isBundleRequest(utterance)).toBe(true);

    const intent = parseBundleIntent(utterance);
    expect(intent).not.toBeNull();
    expect(intent?.occasion).toBe("interview");
    expect(intent?.totalBudget).toBe(5000);
    expect(intent?.requiredCategories).toEqual(["clothing", "footwear", "accessories"]);
  });

  it("detects monsoon travel kit bundle", () => {
    const utterance = "put together a monsoon travel kit under ₹3000";
    expect(isBundleRequest(utterance)).toBe(true);

    const intent = parseBundleIntent(utterance);
    expect(intent).not.toBeNull();
    expect(intent?.occasion).toBe("monsoon");
    expect(intent?.totalBudget).toBe(3000);
    expect(intent?.requiredCategories).toEqual(["outerwear", "accessories", "footwear"]);
  });
});

describe("Bundle Composition", () => {
  it("composes items across required categories within stated budget", async () => {
    const constraints = {
      occasion: "interview",
      useCase: "interview bundle",
      totalBudget: 5000,
      requiredCategories: ["clothing", "footwear", "accessories"],
      rawUtterance: "complete interview outfit under ₹5000",
    };

    const result = await composeBundle(constraints);

    expect(result.items.length).toBeGreaterThan(0);
    expect(result.totalCost).toBeLessThanOrEqual(5000);
    expect(result.budgetRemaining).toBe(5000 - result.totalCost);
  });
});
