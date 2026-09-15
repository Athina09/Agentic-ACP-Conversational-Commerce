import { expect, it, vi } from "vitest";
const { values } = vi.hoisted(() => ({ values: vi.fn() }));
vi.mock("@/lib/infrastructure/ucp/session-store", () => ({ checkoutSessionStore: () => ({ values }) }));
vi.mock("@/lib/returns/return-store", () => ({ getReturnStore: () => ({ values: async () => [] }) }));
import { getOrderInbox } from "../inbox";
it("shows an empty inbox without inserting sample orders", async () => {
  values.mockResolvedValue([]);
  expect((await getOrderInbox()).summary.totalOrders).toBe(0);
});
it("uses exact minor-unit totals and actual timestamps without inventing delivery", async () => {
  values.mockResolvedValue([{ completedAt: 1700000000000, session: { id: "chk-real", status: "completed", line_items: [{ id: "li", item: { id: "test", title: "Test item", price: 500 }, quantity: 2, totals: [{ type: "total", amount: 1000 }] }], totals: [{ type: "total", amount: 5900 }] } }]);
  const order = (await getOrderInbox()).arriving[0];
  expect(order.createdAt).toBe(1700000000000);
  expect(order.status).toBe("processing");
  expect(order.items[0].price).toBe(5);
  expect(order.totalAmountRupees).toBe(59);
  expect(order.items[0].eligibility.eligible).toBe(false);
});

it("uses confirmed delivery time to identify a closing return window", async () => {
  const now = Date.now();
  values.mockResolvedValue([{ completedAt: now - 10 * 86400000, fulfillment: { deliveredAt: now - 6 * 86400000 }, session: { id: "chk-delivered", status: "completed", line_items: [{ id: "li", item: { id: "test-shirt", title: "Cotton shirt", price: 50000 }, quantity: 1, totals: [{ type: "total", amount: 50000 }] }], totals: [{ type: "total", amount: 50000 }] } }]);
  const order = (await getOrderInbox()).needsAttention[0];
  expect(order.status).toBe("delivered");
  expect(order.returnWindowDaysRemaining).toBe(1);
});
