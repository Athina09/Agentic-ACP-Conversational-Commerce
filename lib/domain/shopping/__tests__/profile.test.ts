import { describe, expect, it } from "vitest";
import {
  applyProfileToConstraints,
  emptyPreferences,
  rememberPurchase,
  rememberTurn,
} from "@/lib/domain/shopping/profile";
import type { ShopProfile } from "@/lib/domain/chat/store";

const prefs = {
  ...emptyPreferences(),
  brands: ["amul"],
  colors: ["black"],
  sizes: ["m"],
  styles: ["cotton"],
  dislikes: ["nike"],
  typicalBudget: 2500,
  language: "Hinglish",
};

describe("applyProfileToConstraints", () => {
  it("fills missing colours, sizes, styles, and skips without overwriting this turn", () => {
    const next = applyProfileToConstraints(
      {
        rawUtterance: "saree",
        searchQuery: "saree",
        productNoun: "saree",
        colors: ["red"],
      },
      prefs
    );
    expect(next.colors).toEqual(["red"]);
    expect(next.sizes).toEqual(["m"]);
    expect(next.styles).toEqual(["cotton"]);
    expect(next.excludedBrands).toContain("nike");
    expect(next.brands).toContain("amul");
    expect(next.language).toBe("Hinglish");
    expect(next.maxPrice).toBeUndefined();
  });
});

describe("rememberTurn and purchases", () => {
  const profile: ShopProfile = { lastPicks: [], preferences: emptyPreferences() };

  it("stores brands, colours, and dislikes from chat", () => {
    const next = rememberTurn(profile, {
      utterance: "not nike, black converse shoes size m",
    });
    expect(next.preferences?.dislikes).toContain("nike");
    expect(next.preferences?.colors).toContain("black");
    expect(next.preferences?.brands).toContain("converse");
  });

  it("learns from a purchase", () => {
    const next = rememberPurchase(profile, {
      id: "p-1",
      name: "Amul Gold",
      price: 33,
      at: 1,
      brand: "amul",
    });
    expect(next.lastOrder).toMatch(/Amul Gold/);
    expect(next.purchases?.[0]?.brand).toBe("amul");
    expect(next.preferences?.brands).toContain("amul");
  });
});
