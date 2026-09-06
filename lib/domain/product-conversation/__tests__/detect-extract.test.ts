import { describe, expect, it } from "vitest";
import { detectCategory, isDifferentProductQuery } from "@/lib/domain/product-conversation/detect-category";
import { extractAttributes, parseBudgetChoice } from "@/lib/domain/product-conversation/extract";

describe("category detection", () => {
  it("detects known categories from broad queries", () => {
    expect(detectCategory("I want shoes").category).toBe("shoes");
    expect(detectCategory("Suggest a good saree").category).toBe("saree");
    expect(detectCategory("I need a phone").category).toBe("phone");
    expect(detectCategory("Find a sofa").category).toBe("furniture");
    expect(detectCategory("Show me the best laptop").category).toBe("laptop");
    expect(detectCategory("I want a refrigerator for a family of four").category).toBe("appliance");
    expect(detectCategory("Suggest a wedding dress").category).toBe("dress");
  });

  it("returns null for an unknown category", () => {
    const d = detectCategory("I want a didgeridoo");
    expect(d.category).toBeNull();
    expect(d.confidence).toBe("none");
  });

  it("flags a genuinely different product mid-conversation", () => {
    expect(isDifferentProductQuery("actually I need a phone", "shoes", "shoes")).toBe(true);
    expect(isDifferentProductQuery("make the colour white", "shoes", "shoes")).toBe(false);
    expect(isDifferentProductQuery("running", "shoes", "shoes")).toBe(false);
  });
});

describe("attribute extraction", () => {
  it("pulls everything stated in a detailed shoe query", () => {
    const attrs = extractAttributes(
      "I need black running shoes for men, UK size 9, under ₹3,000",
      "shoes",
      "INR"
    );
    expect(attrs.shoeType).toBe("running");
    expect(attrs.targetUser).toBe("men");
    expect(attrs.size).toBe("UK 9");
    expect(attrs.colour).toBe("black");
    expect(attrs.budget).toEqual({ min: 0, max: 3000, currency: "INR" });
  });

  it("reads a budget range with 'between … and …'", () => {
    const attrs = extractAttributes("running shoes between ₹1,500 and ₹3,000", "shoes", "INR");
    expect(attrs.budget).toEqual({ min: 1500, max: 3000, currency: "INR" });
  });

  it("extracts saree occasion + budget", () => {
    const attrs = extractAttributes("wedding saree under ₹5,000", "saree", "INR");
    expect(attrs.occasion).toBe("wedding");
    expect((attrs.budget as { max: number }).max).toBe(5000);
  });

  it("extracts phone storage + brand from 'iPhone 17 with 256 GB'", () => {
    const attrs = extractAttributes("I need an iPhone 17 with 256 GB storage", "phone", "INR");
    expect(attrs.storage).toBe("256 GB");
    expect(attrs.preferredBrand).toBe("Apple");
    expect(attrs.operatingSystem).toBe("iOS");
  });

  it("extracts laptop usage + budget for a programming ask", () => {
    const attrs = extractAttributes("laptop for programming under ₹70,000", "laptop", "INR");
    expect(attrs.primaryUsage).toBe("programming");
    expect((attrs.budget as { max: number }).max).toBe(70000);
  });

  it("maps family size to a fridge capacity band", () => {
    const attrs = extractAttributes("refrigerator for a family of four", "appliance", "INR");
    expect(attrs.applianceType).toBe("Refrigerator");
    expect(attrs.capacity).toBe("Medium (3-4 people)");
  });

  it("parses a budget chip value", () => {
    expect(parseBudgetChoice("1500-3000", "INR")).toEqual({ min: 1500, max: 3000, currency: "INR" });
    expect(parseBudgetChoice("5000-", "INR")?.min).toBe(5000);
  });
});
