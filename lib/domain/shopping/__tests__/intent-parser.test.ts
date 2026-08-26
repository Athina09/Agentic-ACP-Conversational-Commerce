import { describe, it, expect } from "vitest";
import { parseIntentHeuristic, parseBudget, mergeFollowUp } from "@/lib/domain/shopping/intent";

describe("parseIntentHeuristic", () => {
  it("extracts INR budget with 'under' keyword", () => {
    const result = parseIntentHeuristic("formal shoes under 4000");
    expect(result.maxPrice).toBe(4000);
    expect(result.priceIntent).toBe("cap");
  });

  it("extracts 'around' budget intent", () => {
    const result = parseIntentHeuristic("kurta around 2000 rupees");
    expect(result.maxPrice).toBe(2000);
    expect(result.priceIntent).toBe("around");
  });

  it("extracts 'k' shorthand (5k = 5000)", () => {
    const result = parseIntentHeuristic("shoes under 5k");
    expect(result.maxPrice).toBe(5000);
  });

  it("detects footwear category", () => {
    const result = parseIntentHeuristic("black oxford shoes");
    expect(result.category).toBe("footwear");
    expect(result.productNoun).toBe("shoes");
  });

  it("detects interview occasion", () => {
    const result = parseIntentHeuristic("formal shoes for a job interview");
    expect(result.occasion).toBe("interview");
  });

  it("detects brand", () => {
    const result = parseIntentHeuristic("amul gold milk");
    expect(result.brand).toBe("amul");
  });

  it("detects women audience from 'kurti'", () => {
    const result = parseIntentHeuristic("cotton kurti under 500");
    expect(result.audience).toBe("women");
  });

  it("extracts delivery constraint 'need it tomorrow'", () => {
    const result = parseIntentHeuristic("milk delivery tomorrow");
    expect(result.maxDeliveryDays).toBe(1);
  });

  it("extracts waterproof compatibility", () => {
    const result = parseIntentHeuristic("waterproof hiking shoes");
    expect(result.compatibility).toContain("waterproof");
  });

  it("extracts preferred merchant 'from Amazon'", () => {
    const result = parseIntentHeuristic("shoes from Amazon");
    expect(result.preferredMerchant).toBe("Amazon");
  });

  it("handles Hindi terms: kal, aaj, sasta", () => {
    const result = parseIntentHeuristic("milk kal tak");
    expect(result.maxDeliveryDays).toBe(1);
  });
});

describe("parseBudget", () => {
  it("reads under as a cap", () => {
    expect(parseBudget("under 3000")?.priceIntent).toBe("cap");
  });
});

describe("mergeFollowUp", () => {
  const previous = parseIntentHeuristic("formal shoes for interview under 4000");

  it("keeps previous context on 'cheaper' follow-up", () => {
    const next = parseIntentHeuristic("something cheaper");
    const merged = mergeFollowUp(previous, next, "something cheaper");
    expect(merged.category).toBe("footwear");
    expect(merged.maxPrice).toBeLessThan(4000);
    expect(merged.priceIntent).toBe("cap");
  });

  it("switches context on new product noun", () => {
    const next = parseIntentHeuristic("cotton kurti under 500");
    const merged = mergeFollowUp(previous, next, "cotton kurti under 500");
    expect(merged.productNoun).not.toBe("shoes");
  });

  it("drops the brand on nearby-style and recommend-again", () => {
    const milk = parseIntentHeuristic("amul milk");
    const nearby = mergeFollowUp(
      milk,
      parseIntentHeuristic("Recommend a nearby style"),
      "Recommend a nearby style"
    );
    expect(nearby.brand).toBeUndefined();
    expect(nearby.searchQuery.toLowerCase()).toBe("milk");
    expect(nearby.productNoun).toBe("milk");

    const again = mergeFollowUp(milk, parseIntentHeuristic("Recommend again"), "Recommend again");
    expect(again.brand).toBeUndefined();
    expect(again.searchQuery.toLowerCase()).toBe("milk");
  });
});
