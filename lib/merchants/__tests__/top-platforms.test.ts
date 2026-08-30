import { describe, expect, it } from "vitest";
import { TOP_PLATFORMS, isTopPlatform, normalizePlatformName } from "@/lib/merchants/top-platforms";

describe("TOP_PLATFORMS", () => {
  it("contains exactly 10 top platforms", () => {
    expect(TOP_PLATFORMS.length).toBe(10);
    expect(TOP_PLATFORMS).toEqual([
      "Flipkart",
      "Amazon",
      "Myntra",
      "Nykaa",
      "Blinkit",
      "Zepto",
      "Swiggy Instamart",
      "BigBasket",
      "JioMart",
      "DMart Ready",
    ]);
  });

  it("normalizes platform aliases correctly", () => {
    expect(normalizePlatformName("blinkit")).toBe("Blinkit");
    expect(normalizePlatformName("Swiggy")).toBe("Swiggy Instamart");
    expect(normalizePlatformName("DMart")).toBe("DMart Ready");
    expect(normalizePlatformName("Amazon")).toBe("Amazon");
  });

  it("identifies top platforms reliably", () => {
    expect(isTopPlatform("Flipkart")).toBe(true);
    expect(isTopPlatform("Swiggy Instamart")).toBe(true);
    expect(isTopPlatform("BlinkIt")).toBe(true);
    expect(isTopPlatform("UnknownShop")).toBe(false);
  });
});
