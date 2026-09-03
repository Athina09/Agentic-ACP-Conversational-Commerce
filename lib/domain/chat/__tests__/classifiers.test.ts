import { describe, it, expect } from "vitest";
import {
  looksLikeGreeting,
  looksLikeAffection,
  isShopFollowUp,
  wantsRecommend,
  widensShopSearch,
  wantsLiveCatalog,
} from "@/lib/domain/chat/history";
import { transition } from "@/lib/domain/chat/conversation-state";

describe("looksLikeGreeting", () => {
  it.each(["hi", "hello", "hey", "hi da thambi", "oii", "how are you"])(
    "detects '%s' as greeting",
    (utterance) => {
      expect(looksLikeGreeting(utterance)).toBe(true);
    }
  );

  it.each(["recommend shoes", "formal shoes for interview", "milk"])(
    "does NOT detect '%s' as greeting",
    (utterance) => {
      expect(looksLikeGreeting(utterance)).toBe(false);
    }
  );
});

describe("looksLikeAffection", () => {
  it.each(["I love you", "love u", "ily"])("detects '%s'", (u) => {
    expect(looksLikeAffection(u)).toBe(true);
  });
});

describe("isShopFollowUp", () => {
  it.each([
    "something cheaper",
    "need it faster",
    "from Amazon",
    "under 3000",
    "only blue",
    "cheaper",
    "Nearby style",
    "Show any shoes",
    "high tops",
  ])("detects '%s' as follow-up", (u) => {
    expect(isShopFollowUp(u)).toBe(true);
  });
});

describe("widensShopSearch", () => {
  it("treats nearby-style and recommend-again as a wider retry", () => {
    expect(widensShopSearch("Recommend a nearby style")).toBe(true);
    expect(widensShopSearch("Recommend again")).toBe(true);
    expect(widensShopSearch("Show any milk")).toBe(true);
    expect(widensShopSearch("Recommend me da")).toBe(true);
    expect(widensShopSearch("Recommend something cheaper")).toBe(false);
  });
});

describe("wantsRecommend", () => {
  it("handles typos: reccomend, recomend", () => {
    expect(wantsRecommend("reccomend shoes")).toBe(true);
    expect(wantsRecommend("recomend kurta")).toBe(true);
  });
});

describe("wantsLiveCatalog", () => {
  it("shops 'i want the smiths album from amazxon' instead of chatting", () => {
    expect(wantsLiveCatalog("i want the smiths alabum from amazxon")).toBe(true);
    expect(wantsLiveCatalog("Show vinyl records")).toBe(true);
  });
});

describe("conversation transition", () => {
  it("keeps taking follow-up messages after results", () => {
    const afterResults = transition("showing_results", { type: "USER_MESSAGE", text: "black one" });
    expect(afterResults).toBe("shopping_intent");
  });
});
