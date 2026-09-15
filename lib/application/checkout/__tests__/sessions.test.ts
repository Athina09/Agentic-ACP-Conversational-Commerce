import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredCheckout, UcpCheckoutSession } from "@/lib/domain/checkout/types";
const { records, attach } = vi.hoisted(() => ({ records: new Map<string, StoredCheckout>(), attach: vi.fn() }));
vi.mock("@/lib/infrastructure/ucp/session-store", () => ({ checkoutSessionStore: () => ({ get: async (id: string) => records.get(id), set: async (id: string, value: StoredCheckout) => records.set(id, value) }) }));
vi.mock("@/lib/infrastructure/ucp/attach-razorpay", () => ({ attachRazorpayOrder: attach }));
vi.mock("@/lib/infrastructure/payments/razorpay", () => ({ razorpayConfigured: () => false, razorpayPublicKeyId: () => undefined, verifyRazorpaySignature: () => true }));
vi.mock("@/lib/infrastructure/protocol/trace", () => ({ emitProtocolTrace: () => {} }));
import { completeCheckout, updateCheckout } from "../sessions";
const session = (): UcpCheckoutSession => ({ id: "chk-test", status: "ready_for_complete", ucp: { version: "test", capabilities: {}, payment_handlers: {} }, currency: "INR", line_items: [{ id: "li-1", item: { id: "p-test", title: "Test", price: 5000 }, quantity: 2, totals: [{ type: "total", amount: 10000 }] }], totals: [{ type: "subtotal", amount: 10000 }, { type: "total", amount: 10000 }], buyer: { email: "test@example.com" }, messages: [], links: [], payment: { instruments: [] } });
beforeEach(() => { records.clear(); attach.mockReset(); records.set("chk-test", { session: session() }); });
describe("checkout consistency", () => {
  it("never reports success without a payment order", async () => {
    const result = await completeCheckout("chk-test");
    expect(result?.status).toBe("ready_for_complete");
    expect(result?.messages[0].code).toBe("payment_unavailable");
  });
  it("blocks payment above the stored budget on the server", async () => {
    records.get("chk-test")!.budgetConstraint = { type: "budget_max", value: 50, currency: "INR", statedAt: 1 };
    expect((await completeCheckout("chk-test"))?.messages[0].code).toBe("over_budget");
    expect(records.get("chk-test")?.completedAt).toBeUndefined();
  });
  it("empty basket replacement really removes the items", async () => {
    const result = await updateCheckout("chk-test", [], undefined, "http://localhost");
    expect(result?.line_items).toEqual([]);
    expect(result?.status).toBe("incomplete");
  });
  it("creates a new payment order after the payable amount changes", async () => {
    records.get("chk-test")!.razorpayOrderId = "old-order";
    attach.mockResolvedValue("replacement-order");
    await updateCheckout("chk-test", undefined, undefined, "http://localhost");
    expect(attach).toHaveBeenCalledOnce();
    expect(records.get("chk-test")?.razorpayOrderId).toBe("replacement-order");
  });
});
