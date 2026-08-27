import { describe, it, expect } from "vitest";
import {
  candidateHitsExclusion,
  extractSignalsHeuristic,
  isPriceHesitant,
  mergeSignals,
  parseSignalsJson,
  wantsImmediateOptions,
} from "@/lib/domain/chat/signals";

describe("extractSignalsHeuristic", () => {
  it("extracts hard filters plus soft signals in parallel", () => {
    const signals = extractSignalsHeuristic(
      "Need an elegant dress under 2000 for a wedding this weekend, not flashy, no synthetic"
    );
    expect(signals.explicit_intent).toBe("shop");
    expect(signals.hard_constraints.budget_max).toBe(2000);
    expect(signals.hard_constraints.category).toBe("clothing");
    expect(signals.hard_constraints.exclude).toEqual(expect.arrayContaining(["synthetic", "flashy"]));
    expect(signals.soft_signals.occasion).toBe("wedding");
    expect(signals.soft_signals.style_words).toEqual(expect.arrayContaining(["not flashy", "elegant"]));
    expect(signals.soft_signals.urgency).toBe("this weekend");
    expect(signals.confidence_in_reading).toMatch(/high|medium/);
  });

  it("reads frustration as show-options-now, not a clarifying loop", () => {
    const signals = extractSignalsHeuristic("just show me something already");
    expect(signals.emotional_tone).toBe("frustrated");
    expect(signals.explicit_intent).toBe("shop");
    expect(wantsImmediateOptions(signals)).toBe(true);
  });

  it("reads uncertainty as anxious, not ready to checkout", () => {
    const signals = extractSignalsHeuristic("I don't really know what I want, is this too much?");
    expect(signals.emotional_tone).toBe("anxious");
  });

  it("treats excitement as a reaction, not confirm", () => {
    const signals = extractSignalsHeuristic("omg yes that's perfect!", {
      recentPicks: [{ id: "item_id_3", name: "Silk dress", price: 1899 }],
    });
    expect(signals.emotional_tone).toBe("excited");
    expect(signals.explicit_intent).not.toBe("confirm");
    expect(signals.reacted_to_earlier.liked).toContain("item_id_3");
  });

  it("flags price discomfort after a total", () => {
    const signals = extractSignalsHeuristic("that's a bit much", {
      history: [{ role: "assistant", text: "Total ₹4,299 from the merchant. Confirm to place this order." }],
    });
    expect(signals.reacted_to_earlier.disliked).toContain("too expensive");
    expect(isPriceHesitant(signals, "that's a bit much", [
      { role: "assistant", text: "Total ₹4,299 from the merchant." },
    ])).toBe(true);
  });

  it("carries exclusions and style words across turns", () => {
    const first = extractSignalsHeuristic("wedding dress, no synthetic, not flashy");
    const next = mergeSignals(first, extractSignalsHeuristic("something elegant under 2000"));
    expect(next.hard_constraints.exclude).toEqual(expect.arrayContaining(["synthetic"]));
    expect(next.soft_signals.style_words).toEqual(expect.arrayContaining(["not flashy", "elegant"]));
    expect(next.hard_constraints.budget_max).toBe(2000);
  });
});

describe("parseSignalsJson", () => {
  it("reads the Gemini signal object", () => {
    const parsed = parseSignalsJson(
      JSON.stringify({
        explicit_intent: "refine",
        hard_constraints: { budget_max: 2000, category: "dress", exclude: ["synthetic"] },
        soft_signals: { occasion: "wedding", style_words: ["elegant"], urgency: "this weekend" },
        emotional_tone: "frustrated",
        confidence_in_reading: "high",
        reacted_to_earlier: { liked: ["item_id_3"], disliked: ["too expensive"] },
      })
    );
    expect(parsed?.hard_constraints.budget_max).toBe(2000);
    expect(parsed?.emotional_tone).toBe("frustrated");
    expect(parsed?.reacted_to_earlier.liked).toEqual(["item_id_3"]);
  });
});

describe("candidateHitsExclusion", () => {
  it("drops synthetic fabric when the shopper ruled it out", () => {
    expect(candidateHitsExclusion("Faux silk synthetic gown", ["synthetic"])).toBe(true);
    expect(candidateHitsExclusion("Cotton straight kurta", ["synthetic"])).toBe(false);
  });
});
