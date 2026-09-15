import { describe, expect, it } from "vitest";
import { emptyStore, ensureSeeded, deleteThread, patchThread, startNewThread } from "../shop-store";

describe("honest shopping history", () => {
  it("starts without invented preferences, purchases or conversations", () => {
    const store = emptyStore();
    expect(store.threads).toHaveLength(1);
    expect(store.profile).toEqual({ lastPicks: [] });
    expect(store.threads[0].messages.some((message) => message.role === "user")).toBe(false);
  });
  it("removes untouched examples while preserving user conversations and continued examples", () => {
    const store = emptyStore();
    const example = { ...store.threads[0], id: "seed-ava-example" };
    const continued = { ...example, id: "seed-ava-continued", messages: [{ id: "msg-123-user", role: "user" as const, text: "My actual request" }] };
    const migrated = ensureSeeded({ ...store, seedVersion: 4, activeId: example.id, threads: [example, continued, ...store.threads], profile: { lastPicks: [], lastOrder: "Invented order" } });
    expect(migrated.threads.map((thread) => thread.id)).not.toContain(example.id);
    expect(migrated.threads.map((thread) => thread.id)).toContain(continued.id);
    expect(migrated.threads.map((thread) => thread.id)).toContain(store.activeId);
    expect(migrated.profile.lastOrder).toBeUndefined();
    expect(migrated.threads.some((thread) => thread.id === migrated.activeId)).toBe(true);
    expect(ensureSeeded(migrated)).toBe(migrated);
  });
  it("preserves real preferences when deleting the last conversation", () => {
    const store = emptyStore();
    store.profile.lastOrder = "My actual order";
    expect(deleteThread(store, store.activeId).profile.lastOrder).toBe("My actual order");
  });
  it("does not repopulate examples after deleting the last chat", () => {
    const store = emptyStore();
    expect(deleteThread(store, store.activeId).threads).toHaveLength(1);
    expect(deleteThread(store, store.activeId).profile.purchases).toBeUndefined();
  });
});

it("routes late responses to their original chat without changing the selected chat", () => {
  const store = emptyStore();
  const origin = store.activeId;
  store.threads[0].messages = [{ id: "msg-user", role: "user", text: "Shoes" }];
  const switched = startNewThread(store);
  const next = patchThread(switched, origin, { lookingFor: "shoes" });
  expect(next.activeId).toBe(switched.activeId);
  expect(next.threads.find((thread) => thread.id === origin)?.lookingFor).toBe("shoes");
  expect(next.threads.find((thread) => thread.id === switched.activeId)?.lookingFor).toBeUndefined();
  expect(patchThread(next, "deleted-chat", { lookingFor: "other" })).toBe(next);
});
