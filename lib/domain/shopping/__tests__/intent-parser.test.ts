import { describe, it, expect } from "vitest";
import { parseIntentHeuristic, parseBudget, mergeFollowUp } from "@/lib/domain/shopping/intent";

describe("parseIntentHeuristic", () => {
  it("asks for a broader set on 'best sarees' without inventing a budget", () => {
    const result = parseIntentHeuristic("best sarees");
    expect(result.productNoun).toBe("saree");
    expect(result.requestedCount).toBe(8);
    expect(result.maxPrice).toBeUndefined();
    expect(result.sortBy).toBe("best");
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

  it("parses tanglish 3k kulla as a ₹3000 cap", () => {
    const result = parseIntentHeuristic("college ku black shoes venum 3k kulla");
    expect(result.maxPrice).toBe(3000);
    expect(result.colors).toContain("black");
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

  it("treats a laptop ask as electronics, not clothing", () => {
    const result = parseIntentHeuristic("recommend me a good laptop based on my needs");
    expect(result.productNoun).toBe("laptop");
    expect(result.category).toBe("electronics");
  });

  it("treats a birthday saree as an ethnic ask, not a failed search query", () => {
    const result = parseIntentHeuristic("want a saree for my birthday");
    expect(result.productNoun).toBe("saree");
    expect(result.category).toBe("ethnic");
    expect(result.searchQuery.toLowerCase()).toContain("saree");
    expect(result.searchQuery.toLowerCase()).not.toContain("birthday");
  });

  it("corrects chiiffon and keeps saree intent", () => {
    const result = parseIntentHeuristic("i want a chiiffon saree for a party tomorrow");
    expect(result.productNoun).toBe("saree");
    expect(result.searchQuery.toLowerCase()).toContain("chiffon");
    expect(result.searchQuery.toLowerCase()).not.toContain("chiiffon");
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

  it("captures an arbitrary named store the shopper asks for", () => {
    expect(
      parseIntentHeuristic("i need a black saree from vintage closet of kamali store").preferredMerchant
    ).toBe("Vintage Closet Of Kamali");
    expect(
      parseIntentHeuristic("kurta from House of Masaba boutique").preferredMerchant
    ).toBe("House Of Masaba");
    // a plain description with no store noun must NOT invent a merchant
    expect(parseIntentHeuristic("a black saree for a wedding").preferredMerchant).toBeUndefined();
  });

  it("corrects amazxon/alabum and treats The Smiths as an album ask", () => {
    const result = parseIntentHeuristic("i want the smiths alabum from amazxon");
    expect(result.preferredMerchant).toBe("Amazon");
    expect(result.productNoun).toBe("album");
    expect(result.category).toBe("media");
    expect(result.searchQuery.toLowerCase()).toContain("smiths");
    expect(result.searchQuery.toLowerCase()).toContain("album");
    expect(result.searchQuery.toLowerCase()).not.toContain("amazxon");
    expect(result.searchQuery.toLowerCase()).not.toContain("alabum");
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

  it("does not keep clothing context when the shopper asks for a laptop", () => {
    const clothing = parseIntentHeuristic("formal cotton shirt");
    const merged = mergeFollowUp(
      clothing,
      parseIntentHeuristic("recommend me a good laptop based on my needs"),
      "recommend me a good laptop based on my needs"
    );
    expect(merged.productNoun).toBe("laptop");
    expect(merged.category).toBe("electronics");
  });

  it("treats a misspelled iPhone ask as a new electronics search, not a kurti follow-up", () => {
    const kurtis = parseIntentHeuristic("women cotton kurti under 500");
    const merged = mergeFollowUp(
      kurtis,
      parseIntentHeuristic("iohones 17 pro max"),
      "iohones 17 pro max"
    );
    expect(merged.productNoun).toBe("phone");
    expect(merged.category).toBe("electronics");
    expect(merged.searchQuery.toLowerCase()).toMatch(/iphone/);
    expect(merged.searchQuery.toLowerCase()).not.toMatch(/kurti|kurta/);
    expect(merged.maxPrice).toBeUndefined();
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

  it("keeps converse shoes on only-blue and cheaper without inventing a tiny budget", () => {
    const converse = parseIntentHeuristic("converse shoes");
    const blue = mergeFollowUp(converse, parseIntentHeuristic("only blue"), "only blue");
    expect(blue.brand).toBe("converse");
    expect(blue.productNoun).toBe("shoes");
    expect(blue.colors).toContain("blue");
    expect(blue.searchQuery.toLowerCase()).toMatch(/converse/);

    const cheaper = mergeFollowUp(converse, parseIntentHeuristic("cheaper"), "cheaper");
    expect(cheaper.maxPrice).toBeUndefined();
    expect(cheaper.sortBy).toBe("price_low");
    expect(cheaper.searchQuery.toLowerCase()).toMatch(/converse/);
  });
});
