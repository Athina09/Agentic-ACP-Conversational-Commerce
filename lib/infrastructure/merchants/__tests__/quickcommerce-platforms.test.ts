import { describe, expect, it } from "vitest";
import { pickPlatforms } from "@/lib/infrastructure/merchants/quickcommerce";

const ALL = ["BlinkIt", "Zepto", "Myntra", "Flipkart", "Amazon", "Nykaa"];

describe("pickPlatforms", () => {
  it("searches only Amazon when the shopper asked for Amazon", () => {
    expect(pickPlatforms(ALL, "smiths album", "media", "Amazon")).toEqual(["Amazon"]);
  });

  it("uses Amazon and Flipkart for albums when no store was named", () => {
    expect(pickPlatforms(ALL, "smiths album", "media")).toEqual(["Amazon", "Flipkart"]);
  });

  it("searches Myntra, Flipkart, Amazon, and Nykaa for shoes — not only two fashion stores", () => {
    expect(pickPlatforms(ALL, "converse shoes", "footwear")).toEqual(["Myntra", "Flipkart", "Amazon", "Nykaa"]);
  });

  it("searches Amazon and Flipkart for furniture, not fashion apps", () => {
    expect(pickPlatforms(ALL, "furniture", "home")).toEqual(["Amazon", "Flipkart"]);
  });
});
