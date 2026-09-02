import { describe, expect, it } from "vitest";
import { detectNeedsLLM } from "@/lib/agent/language-detect";
import { parseIntent } from "@/lib/domain/shopping/intent";

describe("multilingual language detection (detectNeedsLLM)", () => {
  it("returns false for plain English queries", () => {
    expect(detectNeedsLLM("formal shoes under 4000")).toBe(false);
    expect(detectNeedsLLM("cotton kurti under 500")).toBe(false);
    expect(detectNeedsLLM("amul milk 1 litre")).toBe(false);
  });

  it("returns true for Hinglish code-mixed queries", () => {
    expect(detectNeedsLLM("bhai shirt chahiye office ke liye, thoda formal wala")).toBe(true);
    expect(detectNeedsLLM("sasta laptop dikhao")).toBe(true);
    expect(detectNeedsLLM("shaadi ke liye achha kurta")).toBe(true);
  });

  it("returns true for Tanglish code-mixed queries", () => {
    expect(detectNeedsLLM("trail shoes irukka 1500 kulla vendum")).toBe(true);
    expect(detectNeedsLLM("nalla dress parunga")).toBe(true);
    expect(detectNeedsLLM("saree irukku 2000 kulla")).toBe(true);
  });

  it("returns true for non-Latin Indic scripts", () => {
    expect(detectNeedsLLM("शर्ट चाहिए ऑफिस के लिए")).toBe(true);
    expect(detectNeedsLLM("அலுவலக சட்டை")).toBe(true);
  });
});

describe("parseIntent cost-conscious routing", () => {
  it("routes plain English to heuristic parser instantly without calling LLM", async () => {
    const result = await parseIntent("formal shoes under 4000");
    expect(result.searchQuery).toBe("formal shoes");
    expect(result.category).toBe("footwear");
    expect(result.maxPrice).toBe(4000);
    expect(result.priceIntent).toBe("cap");
  });
});
