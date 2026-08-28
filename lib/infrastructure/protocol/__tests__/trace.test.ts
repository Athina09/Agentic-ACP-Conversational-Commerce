import { afterEach, describe, expect, it } from "vitest";
import { highlightJson } from "@/lib/infrastructure/protocol/json-highlight";
import { latestProtocolPhase, phaseFromConversation, phaseFromUcpStatus } from "@/lib/infrastructure/protocol/phase";
import {
  clearProtocolTraces,
  compactForTrace,
  emitProtocolTrace,
  ingestProtocolTrace,
  recentProtocolTraces,
  subscribeProtocolTrace,
} from "@/lib/infrastructure/protocol/trace";

afterEach(() => {
  clearProtocolTraces();
});

describe("protocol trace bus", () => {
  it("emits to subscribers and keeps a replay buffer", () => {
    const seen: string[] = [];
    const stop = subscribeProtocolTrace((event) => seen.push(event.label));
    emitProtocolTrace({
      channel: "ucp",
      kind: "http",
      method: "GET",
      path: "/.well-known/ucp",
      label: "GET /.well-known/ucp",
      payload: { ucp: { version: "2026-04-08" } },
    });
    stop();
    expect(seen).toEqual(["GET /.well-known/ucp"]);
    expect(recentProtocolTraces()).toHaveLength(1);
  });

  it("strips long image fields so the demo log stays readable", () => {
    const compact = compactForTrace({
      id: "chk_1",
        image_url: "https://cdn.example.com/very-long-product-photo-path-that-exceeds-sixty-four-chars.jpg?sig=abc",
      line_items: [{ title: "Saree" }],
    }) as Record<string, unknown>;
    expect(String(compact.image_url).endsWith("…")).toBe(true);
    expect(compact.id).toBe("chk_1");
  });

  it("dedupes ingested events by id", () => {
    const event = emitProtocolTrace({
      channel: "ucp",
      kind: "state",
      label: "AWAITING_CONFIRMATION",
      phase: "AWAITING_CONFIRMATION",
    });
    ingestProtocolTrace(event);
    ingestProtocolTrace(event);
    expect(recentProtocolTraces()).toHaveLength(1);
  });
});

describe("protocol phases", () => {
  it("maps conversation + UCP status onto the demo chain", () => {
    expect(phaseFromConversation("awaiting_confirmation")).toBe("AWAITING_CONFIRMATION");
    expect(phaseFromConversation("awaiting_payment")).toBe("CONFIRMED");
    expect(phaseFromConversation("order_complete")).toBe("COMPLETED");
    expect(phaseFromUcpStatus("ready_for_complete")).toBe("AWAITING_CONFIRMATION");
    expect(phaseFromUcpStatus("completed")).toBe("COMPLETED");
    expect(
      latestProtocolPhase([
        {
          id: "1",
          ts: 1,
          channel: "ucp",
          kind: "state",
          label: "x",
          phase: "AWAITING_CONFIRMATION",
          payload: {},
        },
        {
          id: "2",
          ts: 2,
          channel: "ucp",
          kind: "state",
          label: "y",
          phase: "COMPLETED",
          payload: {},
        },
      ])
    ).toBe("COMPLETED");
  });
});

describe("json highlighter", () => {
  it("splits keys, strings, and numbers", () => {
    const tokens = highlightJson({ status: "ready_for_complete", total: 1630, ok: true });
    expect(tokens.some((token) => token.type === "key" && token.text.includes("status"))).toBe(true);
    expect(tokens.some((token) => token.type === "string" && token.text.includes("ready_for_complete"))).toBe(true);
    expect(tokens.some((token) => token.type === "number" && token.text === "1630")).toBe(true);
    expect(tokens.some((token) => token.type === "boolean" && token.text === "true")).toBe(true);
  });
});
