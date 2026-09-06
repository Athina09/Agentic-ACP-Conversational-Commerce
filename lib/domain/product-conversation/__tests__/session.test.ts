import { describe, expect, it } from "vitest";
import {
  createSession,
  editPreferences,
  mergeAnswer,
  missingRequired,
  outstandingAttributes,
  questionsRemaining,
  resetForNewQuery,
} from "@/lib/domain/product-conversation/session";
import { NO_PREFERENCE } from "@/lib/domain/product-conversation/types";

function shoeSession() {
  return createSession({
    query: "I want shoes",
    country: "IN",
    currency: "INR",
    category: "shoes",
    normalizedProductName: "shoes",
    attributes: {},
  });
}

describe("session merge rules", () => {
  it("merges an answer and marks the attribute asked", () => {
    const { session } = mergeAnswer(shoeSession(), "shoeType", "running");
    expect(session.attributes.shoeType).toBe("running");
    expect(session.askedAttributes).toContain("shoeType");
    expect(session.questionCount).toBe(1);
  });

  it("does not re-ask an attribute already collected", () => {
    let s = shoeSession();
    s = mergeAnswer(s, "shoeType", "running").session;
    s = mergeAnswer(s, "targetUser", "men").session;
    const outstanding = outstandingAttributes(s);
    expect(outstanding.required).not.toContain("shoeType");
    expect(outstanding.required).not.toContain("targetUser");
    expect(outstanding.required[0]).toBe("size");
  });

  it("treats a new value for a held attribute as a correction", () => {
    let s = shoeSession();
    s = mergeAnswer(s, "colour", "black").session;
    const res = mergeAnswer(s, "colour", "white");
    expect(res.correction).toBe(true);
    expect(res.session.attributes.colour).toBe("white");
  });

  it("records 'no preference' and never asks again", () => {
    const { session } = mergeAnswer(shoeSession(), "colour", NO_PREFERENCE);
    expect(session.attributes.colour).toBeUndefined();
    expect(session.skippedAttributes).toContain("colour");
    expect(outstandingAttributes(session).optional).not.toContain("colour");
  });

  it("caps questions at 4 (or 5 when a compatibility attr is still missing)", () => {
    let s = shoeSession();
    // size is compatibilityCritical for shoes
    s = mergeAnswer(s, "shoeType", "running").session;
    s = mergeAnswer(s, "targetUser", "men").session;
    s = mergeAnswer(s, "budget", "1500-3000").session;
    s = mergeAnswer(s, "colour", "black").session; // 4 asked, size still missing
    expect(s.questionCount).toBe(4);
    expect(questionsRemaining(s)).toBe(1); // hard ceiling because size missing
    s = mergeAnswer(s, "brand", "nike").session; // 5 asked
    expect(questionsRemaining(s)).toBe(0);
  });

  it("editPreferences replaces a value and clears ready state", () => {
    let s = shoeSession();
    s = mergeAnswer(s, "colour", "black").session;
    s = { ...s, readyToSearch: true, searchQueries: ["x"] };
    const edited = editPreferences(s, { colour: "white", size: "UK 8" });
    expect(edited.attributes.colour).toBe("white");
    expect(edited.attributes.size).toBe("UK 8");
    expect(edited.readyToSearch).toBe(false);
    expect(edited.searchQueries).toEqual([]);
  });

  it("resetForNewQuery wipes collected state but keeps locale", () => {
    let s = shoeSession();
    s = mergeAnswer(s, "shoeType", "running").session;
    const reset = resetForNewQuery(s, {
      query: "I need a phone",
      category: "phone",
      normalizedProductName: "phone",
      attributes: {},
    });
    expect(reset.category).toBe("phone");
    expect(reset.attributes).toEqual({});
    expect(reset.askedAttributes).toEqual([]);
    expect(reset.questionCount).toBe(0);
    expect(reset.currency).toBe("INR");
    expect(missingRequired(reset)).toEqual(["budget", "primaryUsage"]);
  });
});
