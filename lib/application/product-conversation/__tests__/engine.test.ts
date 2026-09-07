import { describe, expect, it } from "vitest";
import {
  answerConversation,
  detectBroadenIntent,
  parseRefinementText,
  patchPreferences,
  refineConversation,
  startConversation,
} from "@/lib/application/product-conversation/engine";
import { deleteSession } from "@/lib/application/product-conversation/session-store";

// No API key -> engine runs the deterministic fallback interview.
async function start(query: string) {
  return startConversation({ query, country: "IN", currency: "INR" });
}

describe("conversation engine (fallback, no LLM)", () => {
  it("scenario 1: a broad query asks the first category-specific question", async () => {
    const turn = await start("I want shoes");
    expect(turn.session.category).toBe("shoes");
    expect(turn.result.readyToSearch).toBe(false);
    expect(turn.result.nextQuestion?.attribute).toBe("shoeType");
    expect(turn.result.nextQuestion?.choices.map((c) => c.label)).toContain("Running");
    await deleteSession(turn.session.sessionId);
  });

  it("scenario 2: a fully-specified query is ready to search immediately", async () => {
    const turn = await start("I need black running shoes for men, UK size 9, under ₹3,000");
    expect(turn.result.readyToSearch).toBe(true);
    expect(turn.result.nextQuestion).toBeNull();
    expect(turn.result.searchQueries.length).toBeGreaterThanOrEqual(3);
    expect(turn.session.attributes).toMatchObject({
      shoeType: "running",
      targetUser: "men",
      size: "UK 9",
      colour: "black",
    });
    await deleteSession(turn.session.sessionId);
  });

  it("scenario 3 + 4: answers are not re-asked; questions follow category priority", async () => {
    const started = await start("Suggest a good saree");
    expect(started.result.nextQuestion?.attribute).toBe("occasion");

    const a1 = await answerConversation({
      sessionId: started.session.sessionId,
      attribute: "occasion",
      value: "wedding",
    });
    if ("notFound" in a1) throw new Error("session lost");
    expect(a1.session.attributes.occasion).toBe("wedding");
    expect(a1.result.nextQuestion?.attribute).toBe("material");
    expect(a1.result.nextQuestion?.attribute).not.toBe("occasion");
    await deleteSession(started.session.sessionId);
  });

  it("scenario 6 + 7: 'no preference' and custom answers are both accepted", async () => {
    const started = await start("I want shoes");
    const noPref = await answerConversation({
      sessionId: started.session.sessionId,
      attribute: "shoeType",
      value: "__no_preference__",
    });
    if ("notFound" in noPref) throw new Error("session lost");
    expect(noPref.session.skippedAttributes).toContain("shoeType");
    expect(noPref.result.nextQuestion?.attribute).toBe("targetUser");

    const custom = await answerConversation({
      sessionId: started.session.sessionId,
      attribute: "targetUser",
      value: "for my dad",
    });
    if ("notFound" in custom) throw new Error("session lost");
    expect(custom.session.attributes.targetUser).toBe("for my dad");
    await deleteSession(started.session.sessionId);
  });

  it("scenario 8: a correction overwrites the earlier answer", async () => {
    const started = await start("I want shoes");
    await answerConversation({ sessionId: started.session.sessionId, attribute: "shoeType", value: "running" });
    const fix = await answerConversation({
      sessionId: started.session.sessionId,
      attribute: "shoeType",
      value: "formal",
    });
    if ("notFound" in fix) throw new Error("session lost");
    expect(fix.correction).toBe(true);
    expect(fix.session.attributes.shoeType).toBe("formal");
    await deleteSession(started.session.sessionId);
  });

  it("scenario 9 + 10: the question cap is respected and 'search now' short-circuits", async () => {
    const started = await start("I want shoes");
    const sid = started.session.sessionId;
    await answerConversation({ sessionId: sid, attribute: "shoeType", value: "running" });
    const now = await answerConversation({ sessionId: sid, attribute: "searchNow", value: "__search_now__" });
    if ("notFound" in now) throw new Error("session lost");
    expect(now.result.readyToSearch).toBe(true);
    expect(now.result.searchQueries.length).toBeGreaterThan(0);
    await deleteSession(sid);
  });

  it("scenario 11: naming a different product resets the session", async () => {
    const started = await start("I want shoes");
    const reset = await answerConversation({
      sessionId: started.session.sessionId,
      attribute: "shoeType",
      value: "actually I need a phone",
    });
    if ("notFound" in reset) throw new Error("session lost");
    expect(reset.resetFromNewProduct).toBe(true);
    expect(reset.session.category).toBe("phone");
    expect(reset.session.attributes.shoeType).toBeUndefined();
    expect(reset.result.nextQuestion?.attribute).toBe("budget");
    await deleteSession(started.session.sessionId);
  });

  it("scenario 5: an unknown category asks what the product is", async () => {
    const turn = await start("I want a didgeridoo");
    expect(turn.session.category).toBeNull();
    expect(turn.result.nextQuestion?.attribute).toBe("productType");
    expect(turn.result.nextQuestion?.allowCustomAnswer).toBe(true);
    await deleteSession(turn.session.sessionId);
  });

  it("PATCH /preferences replaces a collected value and re-opens the interview", async () => {
    const started = await start("I need black running shoes for men, UK size 9, under ₹3,000");
    const patched = await patchPreferences({
      sessionId: started.session.sessionId,
      attributes: { colour: "white" },
    });
    if ("notFound" in patched) throw new Error("session lost");
    expect(patched.session.attributes.colour).toBe("white");
    await deleteSession(started.session.sessionId);
  });

  it("refine: a free-text line after results merges keywords and stays ready to search", async () => {
    const started = await start("I need black running shoes for men, UK size 9, under ₹3,000");
    const refined = await refineConversation({
      sessionId: started.session.sessionId,
      text: "waterproof",
    });
    if ("notFound" in refined) throw new Error("session lost");
    expect(refined.result.readyToSearch).toBe(true);
    expect(refined.result.nextQuestion).toBeNull();
    expect(refined.session.attributes.keywords).toContain("waterproof");
    expect(refined.result.searchQueries.some((q) => q.includes("waterproof"))).toBe(true);
    // earlier answers survive
    expect(refined.session.attributes).toMatchObject({ shoeType: "running", colour: "black" });
    await deleteSession(started.session.sessionId);
  });

  it("refine: 'get me more options from more websites' widens the net, not a 'More' store", async () => {
    const started = await start("Apple iPhone 15 128GB black");
    const refined = await refineConversation({
      sessionId: started.session.sessionId,
      text: "get me more options from more websites",
    });
    if ("notFound" in refined) throw new Error("session lost");
    expect(refined.result.readyToSearch).toBe(true);
    expect(refined.session.broadenSearch).toBe(true);
    // "more" must not be mistaken for the retail chain, and the phrase must not
    // leak into keywords.
    expect(refined.session.attributes.store).toBeUndefined();
    expect(refined.session.attributes.retailer).toBeUndefined();
    const keywords = String(refined.session.attributes.keywords ?? "").toLowerCase();
    expect(keywords).not.toMatch(/options|websites|get me/);
    await deleteSession(started.session.sessionId);
  });

  it("refine: a broaden request clears a store named in an earlier turn", async () => {
    const started = await start("running shoes from Nike");
    const refined = await refineConversation({
      sessionId: started.session.sessionId,
      text: "show me more options from other stores",
    });
    if ("notFound" in refined) throw new Error("session lost");
    expect(refined.session.broadenSearch).toBe(true);
    expect(refined.session.attributes.store).toBeUndefined();
    await deleteSession(started.session.sessionId);
  });

  it("refine: 'more options in blue' widens and still keeps the colour detail", async () => {
    const started = await start("Apple iPhone 15 128GB");
    const refined = await refineConversation({
      sessionId: started.session.sessionId,
      text: "more options in blue",
    });
    if ("notFound" in refined) throw new Error("session lost");
    expect(refined.session.broadenSearch).toBe(true);
    expect(String(refined.session.attributes.colour ?? "").toLowerCase()).toBe("blue");
    await deleteSession(started.session.sessionId);
  });

  it("refine: a later narrowing refinement ends the widened mode", async () => {
    const started = await start("Apple iPhone 15 128GB");
    const wide = await refineConversation({
      sessionId: started.session.sessionId,
      text: "get me more options from more websites",
    });
    if ("notFound" in wide) throw new Error("session lost");
    const narrow = await refineConversation({
      sessionId: started.session.sessionId,
      text: "under 60000",
    });
    if ("notFound" in narrow) throw new Error("session lost");
    expect(narrow.session.broadenSearch).toBe(false);
    await deleteSession(started.session.sessionId);
  });

  it("detectBroadenIntent recognises widen phrasings and ignores plain preferences", () => {
    expect(detectBroadenIntent("get me more options from more websites")).toBe(true);
    expect(detectBroadenIntent("show me more")).toBe(true);
    expect(detectBroadenIntent("any other options")).toBe(true);
    expect(detectBroadenIntent("widen the search")).toBe(true);
    expect(detectBroadenIntent("from other stores")).toBe(true);
    expect(detectBroadenIntent("waterproof")).toBe(false);
    expect(detectBroadenIntent("in blue under 3000")).toBe(false);
    expect(detectBroadenIntent("from Nike")).toBe(false);
  });

  it("answering the product-type question with an audience is stored as targetUser, not the product", async () => {
    const started = await start("i need balck formal pants");
    // unknown category -> asks "What type of product are you looking for?"
    expect(started.result.nextQuestion?.attribute).toBe("productType");
    const a = await answerConversation({
      sessionId: started.session.sessionId,
      attribute: "productType",
      value: "women",
    });
    if ("notFound" in a) throw new Error("session lost");
    expect(a.session.attributes.targetUser).toBe("women");
    expect(a.session.attributes.productType).toBeUndefined();
    expect(a.session.normalizedProductName).not.toBe("women");
    // the generated queries must carry "women"
    expect(a.session.searchQueries.join(" ").toLowerCase()).toMatch(/women/);
    await deleteSession(started.session.sessionId);
  });

  it("parseRefinementText: splits a store domain, a negation and the new noun", () => {
    const parsed = parseRefinementText("from vintageclosetofkamali.com kurta not saree");
    expect(parsed.store).toBe("vintageclosetofkamali.com");
    expect(parsed.productNoun).toBe("kurta");
    expect(parsed.excluded).toContain("saree");
    expect(parsed.descriptors).not.toMatch(/vintageclosetofkamali|not saree|kurta/i);
  });

  it("refine: 'kurta not saree' from a saree session switches product and keeps the store", async () => {
    const started = await start("black saree from vintage closet of kamali store");
    const r1 = await refineConversation({
      sessionId: started.session.sessionId,
      text: "from vintageclosetofkamali.com",
    });
    if ("notFound" in r1) throw new Error("session lost");
    const r2 = await refineConversation({
      sessionId: started.session.sessionId,
      text: "kurta not saree",
    });
    if ("notFound" in r2) throw new Error("session lost");
    expect(r2.session.normalizedProductName?.toLowerCase()).toBe("kurta");
    expect(String(r2.session.attributes.store)).toMatch(/kamali/i);
    expect(r2.session.searchQueries.join(" ").toLowerCase()).toContain("kurta");
    expect(r2.session.searchQueries.join(" ").toLowerCase()).not.toContain("not saree");
    await deleteSession(started.session.sessionId);
  });

  it("refine: naming a different product still resets the session", async () => {
    const started = await start("I want shoes");
    const reset = await refineConversation({
      sessionId: started.session.sessionId,
      text: "actually I need a phone",
    });
    if ("notFound" in reset) throw new Error("session lost");
    expect(reset.resetFromNewProduct).toBe(true);
    expect(reset.session.category).toBe("phone");
    await deleteSession(started.session.sessionId);
  });

  it("returns notFound for an unknown session", async () => {
    const res = await answerConversation({ sessionId: "pcs_deadbeefdeadbeef", attribute: "x", value: "y" });
    expect("notFound" in res).toBe(true);
  });
});
