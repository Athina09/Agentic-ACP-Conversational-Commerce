import { describe, it, expect } from "vitest";
import { shopTalk } from "@/lib/application/shopping/shop-talk";
import { extractSignalsHeuristic } from "@/lib/domain/chat/signals";
import type { Candidate } from "@/lib/domain/shopping/candidates";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";

const constraints: ConstraintSet = {
  rawUtterance: "wedding dress under 2000, no synthetic",
  searchQuery: "wedding dress",
  productNoun: "dress",
  category: "clothing",
  maxPrice: 2000,
  occasion: "wedding",
};

function candidate(id: string, name: string, price: number, extra: Partial<Candidate> = {}): Candidate {
  return {
    product: {
      id,
      name,
      category: "clothing",
      price,
      mrp: price + 200,
      occasion_tags: ["wedding"],
      description: name,
      image_url: "",
      stock: 4,
      delivery_days: 2,
      rating: 4.4,
      review_count: 20,
      cod: true,
      ships_from: "IN",
      variants: [],
      source: "local",
    },
    score: 10,
    reasoning: "Matches dress",
    suitsYou: id === "item_id_3",
    ...extra,
  };
}

describe("shopTalk tone branches", () => {
  it("keeps frustrated replies short and skips a clarifying question", async () => {
    const signals = extractSignalsHeuristic("just show me something already");
    const result = await shopTalk({
      utterance: "just show me something already",
      constraints,
      candidates: [candidate("item_id_3", "Cotton wrap dress", 1899)],
      signals,
      useLlm: false,
    });
    expect(result.reply.split(/[.!?]/).filter((part) => part.trim()).length).toBeLessThanOrEqual(2);
    expect(result.reply).not.toMatch(/\?/ );
    expect(result.reply.toLowerCase()).not.toMatch(/i (can )?tell you're|frustrated|sense you're/);
  });

  it("keeps excitement navigational instead of charging", async () => {
    const signals = extractSignalsHeuristic("omg yes that's perfect!");
    const result = await shopTalk({
      utterance: "omg yes that's perfect!",
      constraints,
      candidates: [candidate("item_id_3", "Cotton wrap dress", 1899)],
      signals,
      useLlm: false,
    });
    expect(result.reply.toLowerCase()).toMatch(/option|navigate|pick/);
    expect(result.followUps.some((chip) => /yes, pay/i.test(chip))).toBe(false);
    expect(result.followUps.some((chip) => /under|compare|cheaper|black|style/i.test(chip))).toBe(true);
  });

  it("offers a cheaper pick when the shopper hesitates on price", async () => {
    const signals = extractSignalsHeuristic("that's a bit much", {
      history: [{ role: "assistant", text: "Total ₹2,499 from the merchant." }],
    });
    const result = await shopTalk({
      utterance: "that's a bit much",
      constraints,
      candidates: [
        candidate("item_id_1", "Silk gown", 2499),
        candidate("item_id_2", "Cotton wrap dress", 1299, {
          merchantDiscount: { label: "Merchant listing offer", amount: 200 },
        }),
      ],
      signals,
      offerCheaper: true,
      useLlm: false,
    });
    expect(result.reply).toMatch(/Cotton wrap dress|1,299|Merchant listing offer/);
  });

  it("says nothing matched instead of inventing products when the catalog is empty", async () => {
    const result = await shopTalk({
      utterance: "The Queen Is Dead vinyl",
      constraints: {
        rawUtterance: "i want the smiths album from amazon",
        searchQuery: "smiths album",
        productNoun: "album",
        category: "media",
        preferredMerchant: "Amazon",
      },
      candidates: [],
      useLlm: true,
    });
    expect(result.usedAI).toBe(false);
    expect(result.reply.toLowerCase()).toMatch(/nothing purchasable|on amazon/);
    expect(result.reply.toLowerCase()).not.toMatch(/queen is dead|meat is murder/);
  });
});
