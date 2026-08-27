import { describe, expect, it } from "vitest";
import { isReturnRequest, parseReturnIntent } from "@/lib/agent/return-intent";
import { checkReturnEligibility } from "@/lib/returns/eligibility";
import { createReturnRequest } from "@/lib/returns/process-return";
import type { UcpCheckoutSession } from "@/lib/domain/checkout/types";

function mockCompletedSession(overrides?: Partial<UcpCheckoutSession>): UcpCheckoutSession {
  return {
    ucp: { version: "2026-04-08", capabilities: {}, payment_handlers: {} },
    id: "chk_test1234",
    status: "completed",
    messages: [],
    currency: "INR",
    line_items: [
      {
        id: "li_shoes",
        item: {
          id: "p-oxford-black",
          title: "Men's Black Leather Oxford Shoes",
          price: 249900, // 2499 INR in minor units
          image_url: "/oxford.jpg",
        },
        quantity: 1,
        totals: [{ type: "total", amount: 249900 }],
      },
      {
        id: "li_lipstick",
        item: {
          id: "p-lipstick-red",
          title: "Matte Red Lipstick",
          price: 89900, // 899 INR
          image_url: "/lipstick.jpg",
        },
        quantity: 1,
        totals: [{ type: "total", amount: 89900 }],
      },
    ],
    totals: [{ type: "total", amount: 339800 }],
    payment: { instruments: [] },
    links: [],
    ...overrides,
  };
}

describe("Return Intent Parser", () => {
  it("detects return intent with order ID and reason", () => {
    const utterance = "This doesn't fit, I want to return #chk_test1234";
    expect(isReturnRequest(utterance)).toBe(true);

    const intent = parseReturnIntent(utterance);
    expect(intent.isReturnOrExchange).toBe(true);
    expect(intent.type).toBe("return");
    expect(intent.orderId).toBe("chk_test1234");
    expect(intent.reason).toBe("Size / fit issue");
  });

  it("detects exchange intent with replacement size", () => {
    const utterance = "Can I exchange chk_test1234 for a size 9?";
    expect(isReturnRequest(utterance)).toBe(true);

    const intent = parseReturnIntent(utterance);
    expect(intent.type).toBe("exchange");
    expect(intent.orderId).toBe("chk_test1234");
    expect(intent.exchangeDetails?.desiredSize).toBe("9");
  });

  it("asks for clarification if order ID is missing and context is empty", () => {
    const utterance = "I want to return the shoes";
    const intent = parseReturnIntent(utterance);
    expect(intent.needsClarification).toBe(true);
    expect(intent.clarificationPrompt).toContain("Order ID");
  });
});

describe("Return Eligibility & Process", () => {
  it("approves return for eligible item within return window", async () => {
    const session = mockCompletedSession();
    const eligibility = checkReturnEligibility("chk_test1234", "p-oxford-black", session, 2);
    expect(eligibility.eligible).toBe(true);

    const result = await createReturnRequest({
      orderId: "chk_test1234",
      itemId: "p-oxford-black",
      reason: "Size / fit issue",
      type: "return",
      session,
      simulatedAgeDays: 2,
    });

    expect(result.request).not.toBeNull();
    expect(result.request?.status).toBe("approved");
    expect(result.request?.refundAmount).toBe(2499);
    expect(result.instructions).toContain("refund of ₹2,499");
  });

  it("rejects return for non-returnable category (e.g. beauty/makeup)", async () => {
    const session = mockCompletedSession();
    const eligibility = checkReturnEligibility("chk_test1234", "p-lipstick-red", session, 2);
    expect(eligibility.eligible).toBe(false);
    expect(eligibility.reason).toContain("non-returnable");

    const result = await createReturnRequest({
      orderId: "chk_test1234",
      itemId: "p-lipstick-red",
      reason: "Changed mind",
      type: "return",
      session,
      simulatedAgeDays: 2,
    });

    expect(result.request).toBeNull();
    expect(result.error).toContain("non-returnable");
  });

  it("rejects return if return window (7 days) has expired", async () => {
    const session = mockCompletedSession();
    const eligibility = checkReturnEligibility("chk_test1234", "p-oxford-black", session, 10);
    expect(eligibility.eligible).toBe(false);
    expect(eligibility.reason).toContain("expired");

    const result = await createReturnRequest({
      orderId: "chk_test1234",
      itemId: "p-oxford-black",
      reason: "Size issue",
      type: "return",
      session,
      simulatedAgeDays: 10, // 10 days > 7 day window
    });

    expect(result.request).toBeNull();
    expect(result.error).toContain("expired");
  });

  it("processes exchange request with replacement size instructions", async () => {
    const session = mockCompletedSession();
    const result = await createReturnRequest({
      orderId: "chk_test1234",
      itemId: "p-oxford-black",
      reason: "Too small",
      type: "exchange",
      exchangeDetails: { desiredSize: "9", desiredVariant: "Size 9" },
      session,
      simulatedAgeDays: 1,
    });

    expect(result.request).not.toBeNull();
    expect(result.request?.type).toBe("exchange");
    expect(result.request?.exchangeDetails?.desiredSize).toBe("9");
    expect(result.instructions).toContain("Size 9 will ship within 2 business days");
  });
});
