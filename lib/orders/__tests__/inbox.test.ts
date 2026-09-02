import { describe, expect, it } from "vitest";
import { getOrderInbox } from "@/lib/orders/inbox";
import { checkReturnEligibility } from "@/lib/returns/eligibility";

describe("Universal Order Inbox (getOrderInbox)", () => {
  it("retrieves and categorizes orders into four distinct inbox groups", async () => {
    const result = await getOrderInbox();

    expect(result).toHaveProperty("arriving");
    expect(result).toHaveProperty("needsAttention");
    expect(result).toHaveProperty("returnable");
    expect(result).toHaveProperty("closed");

    expect(Array.isArray(result.arriving)).toBe(true);
    expect(Array.isArray(result.needsAttention)).toBe(true);
    expect(Array.isArray(result.returnable)).toBe(true);
    expect(Array.isArray(result.closed)).toBe(true);

    expect(result.summary.totalOrders).toBeGreaterThan(0);
  });

  it("reuses checkReturnEligibility to determine return window and eligibility", () => {
    // Reused eligibility test check
    const eligibility = checkReturnEligibility("chk_demo_returnable1", "p-chiffon-saree", null, 2);
    expect(eligibility.eligible).toBe(false); // session null => ineligible
  });

  it("correctly flags orders with closing return windows (< 2 days) as needsAttention", async () => {
    const result = await getOrderInbox();
    const attentionOrder = result.needsAttention.find((o) => o.id === "chk_demo_attention1");
    expect(attentionOrder).toBeDefined();
    expect(attentionOrder?.categoryGroup).toBe("needsAttention");
    expect(attentionOrder?.attentionReason).toBeDefined();
  });
});
