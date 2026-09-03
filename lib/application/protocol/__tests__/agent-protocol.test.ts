import { describe, it, expect } from "vitest";
import { checkoutRecapCopy, sessionAmount } from "@/lib/application/protocol/checkout-copy";
import type { UcpCheckoutSession } from "@/lib/domain/checkout/types";
import { classifyIntent } from "@/lib/domain/chat/intent-classify";
import { isPurchasable } from "@/lib/domain/product";
import { MAX_SHOP_CANDIDATES } from "@/lib/domain/shopping/candidates";

function session(overrides: Partial<UcpCheckoutSession> = {}): UcpCheckoutSession {
  return {
    ucp: {
      version: "2026-04-08",
      capabilities: {},
      payment_handlers: { "dev.ucp.mock_payment": [{}] },
    },
    id: "chk_test",
    status: "ready_for_complete",
    messages: [],
    currency: "INR",
    line_items: [
      {
        id: "li_1",
        item: { id: "p1", title: "Oxford Black", price: 349900 },
        quantity: 1,
        totals: [{ type: "total", amount: 349900 }],
      },
    ],
    totals: [
      { type: "subtotal", amount: 349900 },
      { type: "shipping", amount: 0 },
      { type: "tax", amount: 0 },
      { type: "total", amount: 349900 },
    ],
    links: [],
    payment: { instruments: [] },
    ...overrides,
  };
}

describe("session is the source of truth", () => {
  it("quotes the merchant total, never a computed stand-in", () => {
    const copy = checkoutRecapCopy(session());
    expect(copy.reply).toContain("₹3,499");
    expect(sessionAmount(session(), "total")).toBe(3499);
  });

  it("refuses to invent a total when the session has none", () => {
    const copy = checkoutRecapCopy(session({ totals: [] }));
    expect(copy.reply.toLowerCase()).toMatch(/checking/);
    expect(copy.reply).not.toMatch(/₹/);
  });
});

describe("purchase confirmation", () => {
  it("treats explicit yes as confirmation", () => {
    expect(classifyIntent("Yes, pay").type).toBe("confirm_purchase");
    expect(classifyIntent("confirm").type).toBe("confirm_purchase");
  });

  it("does not treat enthusiasm as confirmation", () => {
    expect(classifyIntent("love it").type).toBe("chat");
    expect(classifyIntent("looks good").type).toBe("chat");
    expect(classifyIntent("wow").type).toBe("chat");
    expect(classifyIntent("omg yes that's perfect").type).toBe("chat");
    expect(classifyIntent("that's the one").type).toBe("chat");
  });

  it("keeps buy language as pay_now, not silent complete", () => {
    expect(classifyIntent("buy this").type).toBe("pay_now");
  });
});

describe("purchasable hard filter", () => {
  it("rejects zero stock and zero price", () => {
    expect(
      isPurchasable({
        id: "x",
        name: "Gone",
        category: "footwear",
        price: 0,
        mrp: 100,
        occasion_tags: [],
        description: "",
        image_url: "",
        stock: 4,
        delivery_days: 1,
        rating: 4,
        review_count: 1,
        cod: true,
        ships_from: "IN",
        variants: [],
      })
    ).toBe(false);
    expect(
      isPurchasable({
        id: "y",
        name: "OOS",
        category: "footwear",
        price: 999,
        mrp: 1299,
        occasion_tags: [],
        description: "",
        image_url: "",
        stock: 0,
        delivery_days: 1,
        rating: 4,
        review_count: 1,
        cod: true,
        ships_from: "IN",
        variants: [],
      })
    ).toBe(false);
  });

  it("caps the shop set at 8", () => {
    expect(MAX_SHOP_CANDIDATES).toBe(8);
  });
});
