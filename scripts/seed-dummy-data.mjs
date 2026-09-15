// One-off script for seeding demo orders/spend/bundles into the shared KV store —
// not run automatically anywhere. Usage:
//   UPSTASH_REDIS_URL=... UPSTASH_REDIS_TOKEN=... node scripts/seed-dummy-data.mjs
// (same var names as lib/infrastructure/store/index.ts; falls back to
// MemoryKVStore in the app when unset, but this script always needs real Redis
// since it writes from a separate process than the app.)
import { Redis } from "@upstash/redis";
import { randomUUID } from "crypto";

const url = process.env.UPSTASH_REDIS_URL;
const token = process.env.UPSTASH_REDIS_TOKEN;
if (!url || !token) {
  console.error("Set UPSTASH_REDIS_URL and UPSTASH_REDIS_TOKEN before running this script.");
  process.exit(1);
}
const redis = new Redis({ url, token });

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();
const toMinor = (rupees) => Math.round(rupees * 100);

function newId() {
  return `chk_${randomUUID().slice(0, 8)}`;
}

function ucpMeta() {
  return {
    version: "2026-04-08",
    capabilities: {
      "dev.ucp.shopping.checkout": [{ version: "2026-04-08" }],
      "dev.ucp.shopping.discounts": [{ version: "2026-04-08" }],
    },
    payment_handlers: {
      "com.razorpay.standard_checkout": [
        {
          id: "razorpay_test",
          version: "2026-04-08",
          spec: "https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/",
          available_instruments: [{ type: "upi" }, { type: "card" }, { type: "netbanking" }],
          config: { mode: "test", currency: "INR", country: "IN", key_id: "rzp_test_seed" },
        },
      ],
    },
  };
}

function lineItem(id, title, price, qty, image) {
  const unit = toMinor(price);
  const total = unit * qty;
  return {
    id: `li_${randomUUID().slice(0, 8)}`,
    item: { id, title, price: unit, image_url: image },
    quantity: qty,
    totals: [{ type: "total", amount: total }],
  };
}

function buildSession(id, items, buyerName) {
  const subtotal = items.reduce((sum, li) => sum + li.totals.find((t) => t.type === "total").amount, 0);
  const freeDeliveryMin = toMinor(999);
  const shipping = subtotal >= freeDeliveryMin ? 0 : toMinor(79);
  return {
    ucp: ucpMeta(),
    id,
    status: "completed",
    messages: [],
    currency: "INR",
    line_items: items,
    totals: [
      { type: "subtotal", amount: subtotal },
      { type: "shipping", amount: shipping },
      { type: "tax", amount: 0 },
      { type: "total", amount: subtotal + shipping },
    ],
    buyer: { email: "shopper@example.com", full_name: buyerName },
    shipping: { name: buyerName, address: "221B, Green Park Extension", city: "New Delhi", postal_code: "110016", country: "IN" },
    links: [{ type: "terms_of_service", url: "https://acp-conversational-commerce.vercel.app/" }],
    payment: { instruments: [] },
    continue_url: "https://acp-conversational-commerce.vercel.app/",
  };
}

const orders = [
  {
    // Delivered ~15 days ago -> return window (7 days) long expired -> "closed"
    id: newId(),
    completedAt: now - 15 * DAY,
    fulfillment: { shippedAt: now - 14 * DAY, deliveredAt: now - 15 * DAY, estimatedDeliveryAt: now - 15 * DAY },
    items: [
      lineItem("p-cotton-kurta", "Men's Cotton Straight Kurta", 1299, 1, "https://cdn.dummyjson.com/product-images/mens-shirts/man-short-sleeve-shirt/1.webp"),
      lineItem("p-jhumkas", "Oxidised Jhumka Earrings", 599, 1),
    ],
  },
  {
    // Delivered 3 days ago -> well within return window -> "returnable"
    id: newId(),
    completedAt: now - 3 * DAY,
    fulfillment: { shippedAt: now - 4 * DAY, deliveredAt: now - 3 * DAY, estimatedDeliveryAt: now - 3 * DAY },
    items: [lineItem("p-hiking-shoes", "TrailGrip Hiking Shoes", 3299, 1)],
  },
  {
    // Delivered 6 days ago -> return window closes in 1 day -> "needsAttention"
    id: newId(),
    completedAt: now - 6 * DAY,
    fulfillment: { shippedAt: now - 7 * DAY, deliveredAt: now - 6 * DAY, estimatedDeliveryAt: now - 6 * DAY },
    items: [lineItem("p-navy-blazer", "Slim-Fit Navy Blazer", 4599, 1)],
  },
  {
    // Shipped, in transit, arriving in 2 days -> "arriving"
    id: newId(),
    completedAt: now - 1 * DAY,
    fulfillment: { shippedAt: now - 1 * DAY, estimatedDeliveryAt: now + 2 * DAY },
    items: [
      lineItem("p-sneakers", "Court Sneakers", 2199, 1),
      lineItem("p-silk-tie", "Silk Knit Tie", 899, 1),
    ],
  },
  {
    // Shipped, estimated delivery already passed, never delivered -> "needsAttention" (delayed)
    id: newId(),
    completedAt: now - 5 * DAY,
    fulfillment: { shippedAt: now - 4 * DAY, estimatedDeliveryAt: now - 1 * DAY },
    items: [lineItem("p-leather-bag", "Leather Commuter Messenger Bag", 2799, 1)],
  },
  {
    // Just placed, not shipped yet -> "arriving" (Order Placed)
    id: newId(),
    completedAt: now - 4 * 60 * 60 * 1000,
    fulfillment: {},
    items: [lineItem("p-rain-jacket", "Packable Waterproof Rain Jacket", 1899, 1)],
  },
];

async function main() {
  for (const order of orders) {
    const session = buildSession(order.id, order.items, "Priya Sharma");
    const stored = {
      session,
      razorpayOrderId: `order_seed_${order.id.slice(4)}`,
      completedAt: order.completedAt,
      fulfillment: order.fulfillment,
    };
    await redis.set(order.id, JSON.stringify(stored));
    console.log("seeded order", order.id, "items:", order.items.map((i) => i.item.title).join(", "));
  }

  // Spend budget cap
  await redis.set("spend-budget:self", JSON.stringify({ monthly: 15000, weekly: 4000 }));
  console.log("seeded spend budget: monthly ₹15,000 / weekly ₹4,000");

  // Saved bundles
  const bundles = [
    { id: randomUUID(), name: "Weekly groceries", categories: ["grocery"], maxBudget: 2000, createdAt: now - 10 * DAY },
    { id: randomUUID(), name: "Office essentials", categories: ["clothing", "accessories", "footwear"], maxBudget: 6000, createdAt: now - 6 * DAY },
    { id: randomUUID(), name: "Festive shopping", categories: ["ethnic", "jewellery"], maxBudget: 8000, createdAt: now - 2 * DAY },
  ];
  await redis.set("saved-bundles:self", JSON.stringify(bundles));
  console.log("seeded", bundles.length, "saved bundles");
}

main().then(() => {
  console.log("done");
  process.exit(0);
}).catch((err) => {
  console.error(err);
  process.exit(1);
});
