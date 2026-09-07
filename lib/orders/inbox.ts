import { checkoutSessionStore } from "@/lib/infrastructure/ucp/session-store";
import { checkReturnEligibility, RETURN_WINDOW_DAYS } from "@/lib/returns/eligibility";
import { getReturnStore } from "@/lib/returns/return-store";
import type { UcpCheckoutSession, StoredCheckout } from "@/lib/domain/checkout/types";
import type { ReturnEligibility, ReturnRequest } from "@/lib/returns/types";
import { getProductById } from "@/lib/infrastructure/persistence/catalog";

export interface InboxOrderItem {
  id: string;
  title: string;
  price: number;
  quantity: number;
  imageUrl?: string;
  category?: string;
  merchant?: string;
  eligibility: ReturnEligibility;
  existingReturn?: ReturnRequest | null;
}

export interface InboxOrder {
  id: string;
  status: "processing" | "shipped" | "delivered" | "delayed" | "canceled";
  statusLabel: string;
  createdAt: number;
  deliveryEstimateDate: string;
  deliveryDaysRemaining: number;
  merchant: string;
  shippingAddress?: string;
  items: InboxOrderItem[];
  totals: { type: string; amount: number }[];
  totalAmountRupees: number;
  categoryGroup: "arriving" | "needsAttention" | "returnable" | "closed";
  attentionReason?: string;
  returnWindowDaysRemaining?: number;
  rawSession?: UcpCheckoutSession;
}

export interface OrderInboxResult {
  arriving: InboxOrder[];
  needsAttention: InboxOrder[];
  returnable: InboxOrder[];
  closed: InboxOrder[];
  summary: {
    totalOrders: number;
    arrivingCount: number;
    needsAttentionCount: number;
    returnableCount: number;
    closedCount: number;
  };
}

/** Seed demo orders to populate the inbox if no checkout sessions exist yet */
function getDemoOrders(): StoredCheckout[] {
  return [
    {
      // Needs Attention (Return window closes tomorrow!)
      session: {
        ucp: { version: "2026-04-08", capabilities: {}, payment_handlers: {} },
        id: "chk_demo_attention1",
        status: "completed",
        messages: [],
        currency: "INR",
        line_items: [
          {
            id: "li_nike_1",
            item: {
              id: "p-nike-running",
              title: "Nike Air Zoom Pegasus Running Shoes",
              price: 5499,
              image_url: "https://images.unsplash.com/photo-1542291026-7eec264c27ff?w=500&auto=format&fit=crop&q=60",
            },
            quantity: 1,
            totals: [{ type: "total", amount: 549900 }],
          },
        ],
        totals: [{ type: "total", amount: 549900 }],
        buyer: { first_name: "Rahul", email: "rahul@example.com" },
        shipping: { name: "Rahul Sharma", address: "Koramangala 4th Block", city: "Bengaluru" },
        links: [],
        payment: { instruments: [] },
      },
    },
    {
      // Needs Attention (Late delivery!)
      session: {
        ucp: { version: "2026-04-08", capabilities: {}, payment_handlers: {} },
        id: "chk_demo_attention2",
        status: "ready_for_complete",
        messages: [],
        currency: "INR",
        line_items: [
          {
            id: "li_earbuds_1",
            item: {
              id: "p-earbuds-pro",
              title: "Wireless Active Noise Cancelling Earbuds",
              price: 2999,
              image_url: "https://images.unsplash.com/photo-1590658268037-6bf12165a8df?w=500&auto=format&fit=crop&q=60",
            },
            quantity: 1,
            totals: [{ type: "total", amount: 299900 }],
          },
        ],
        totals: [{ type: "total", amount: 299900 }],
        buyer: { first_name: "Rahul", email: "rahul@example.com" },
        shipping: { name: "Rahul Sharma", address: "Indiranagar 100ft Rd", city: "Bengaluru" },
        links: [],
        payment: { instruments: [] },
      },
    },
    {
      // Arriving (In Transit, delivery expected tomorrow)
      session: {
        ucp: { version: "2026-04-08", capabilities: {}, payment_handlers: {} },
        id: "chk_demo_arriving1",
        status: "completed",
        messages: [],
        currency: "INR",
        line_items: [
          {
            id: "li_kurta_1",
            item: {
              id: "p-cotton-kurta",
              title: "Men's Cotton Straight Festive Kurta",
              price: 1299,
              image_url: "https://cdn.dummyjson.com/product-images/mens-shirts/man-short-sleeve-shirt/1.webp",
            },
            quantity: 1,
            totals: [{ type: "total", amount: 129900 }],
          },
        ],
        totals: [{ type: "total", amount: 129900 }],
        buyer: { first_name: "Rahul", email: "rahul@example.com" },
        shipping: { name: "Rahul Sharma", address: "MG Road", city: "Bengaluru" },
        links: [],
        payment: { instruments: [] },
      },
    },
    {
      // Returnable (Delivered 2 days ago, 5 days left in return window)
      session: {
        ucp: { version: "2026-04-08", capabilities: {}, payment_handlers: {} },
        id: "chk_demo_returnable1",
        status: "completed",
        messages: [],
        currency: "INR",
        line_items: [
          {
            id: "li_saree_1",
            item: {
              id: "p-chiffon-saree",
              title: "Chiffon Embroidered Designer Saree",
              price: 2499,
              image_url: "https://images.unsplash.com/photo-1610030469983-98e550d6193c?w=500&auto=format&fit=crop&q=60",
            },
            quantity: 1,
            totals: [{ type: "total", amount: 249900 }],
          },
        ],
        totals: [{ type: "total", amount: 249900 }],
        buyer: { first_name: "Rahul", email: "rahul@example.com" },
        shipping: { name: "Rahul Sharma", address: "HSR Layout", city: "Bengaluru" },
        links: [],
        payment: { instruments: [] },
      },
    },
    {
      // Closed (Delivered 12 days ago, return window expired)
      session: {
        ucp: { version: "2026-04-08", capabilities: {}, payment_handlers: {} },
        id: "chk_demo_closed1",
        status: "completed",
        messages: [],
        currency: "INR",
        line_items: [
          {
            id: "li_milk_1",
            item: {
              id: "p-amul-milk",
              title: "Amul Taaza Toned Fresh Milk (1L)",
              price: 68,
              image_url: "/products/amul-taaza-1l.jpg",
            },
            quantity: 2,
            totals: [{ type: "total", amount: 13600 }],
          },
        ],
        totals: [{ type: "total", amount: 13600 }],
        buyer: { first_name: "Rahul", email: "rahul@example.com" },
        shipping: { name: "Rahul Sharma", address: "Whitefield", city: "Bengaluru" },
        links: [],
        payment: { instruments: [] },
      },
    },
  ];
}

export async function getOrderInbox(): Promise<OrderInboxResult> {
  const store = checkoutSessionStore();
  const rawStored: StoredCheckout[] = [];

  if (typeof store.values === "function") {
    const all = await store.values();
    // An order is a checkout the shopper actually paid for (Razorpay -> "completed").
    // Half-finished carts ("incomplete" / "ready_for_complete") are not orders.
    rawStored.push(
      ...all.filter((item) => item?.session && item.session.status === "completed")
    );
  }

  // Show the sample orders only until the shopper has completed a real checkout.
  const hasRealOrder = rawStored.some((item) => !item.session.id.startsWith("chk_demo"));
  if (!hasRealOrder) {
    const existingIds = new Set(rawStored.map((item) => item.session.id));
    for (const demo of getDemoOrders()) {
      if (!existingIds.has(demo.session.id)) rawStored.push(demo);
    }
  }

  const returnStore = getReturnStore();
  const existingReturns: ReturnRequest[] = [];
  if (typeof returnStore.values === "function") {
    const returnsList = await returnStore.values();
    existingReturns.push(...returnsList);
  }

  const arriving: InboxOrder[] = [];
  const needsAttention: InboxOrder[] = [];
  const returnable: InboxOrder[] = [];
  const closed: InboxOrder[] = [];

  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  for (const stored of rawStored) {
    const session = stored.session;

    // Assign realistic simulated dates for demo orders to test inbox categories accurately
    let simulatedAgeDays = 0;
    let isDelivered = false;
    let isLateDelivery = false;
    let isShippedInTransit = false;

    if (session.id === "chk_demo_attention1") {
      simulatedAgeDays = 6; // 6 days old => 1 day left in 7-day window -> Needs Attention!
      isDelivered = true;
    } else if (session.id === "chk_demo_attention2") {
      simulatedAgeDays = 3;
      isLateDelivery = true; // Expected yesterday, still in transit -> Needs Attention!
    } else if (session.id === "chk_demo_arriving1") {
      simulatedAgeDays = 1;
      isShippedInTransit = true; // In transit -> Arriving!
    } else if (session.id === "chk_demo_returnable1") {
      simulatedAgeDays = 2; // 2 days old => 5 days left -> Returnable!
      isDelivered = true;
    } else if (session.id === "chk_demo_closed1") {
      simulatedAgeDays = 12; // Expired window -> Closed
      isDelivered = true;
    } else {
      // Live real user checkout
      simulatedAgeDays = 1;
      isDelivered = session.status === "completed";
    }

    const createdAt = now - simulatedAgeDays * dayMs;
    const deliveryDateObj = new Date(createdAt + (isShippedInTransit ? 1 : 2) * dayMs);
    const deliveryEstimateDate = deliveryDateObj.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
    const deliveryDaysRemaining = Math.max(0, Math.ceil((deliveryDateObj.getTime() - now) / dayMs));

    // Process line items with EXISTING checkReturnEligibility function
    const items: InboxOrderItem[] = session.line_items.map((lineItem) => {
      const catalogProd = getProductById(lineItem.item.id);
      const merchant =
        catalogProd?.merchant ||
        catalogProd?.ships_from ||
        (session.id.includes("amazon") ? "Amazon" : session.id.includes("flipkart") ? "Flipkart" : "ACP Mart India");

      // REUSE existing checkReturnEligibility function
      const eligibility = checkReturnEligibility(
        session.id,
        lineItem.item.id,
        session,
        simulatedAgeDays
      );

      const existingReturn = existingReturns.find(
        (r) => r.orderId === session.id && (r.itemId === lineItem.item.id || r.itemId === lineItem.id)
      ) || null;

      const priceTotal = lineItem.totals.find((t) => t.type === "total")?.amount ?? (lineItem.item.price * lineItem.quantity);
      const priceRupees = Math.round(priceTotal > 1000 ? priceTotal / 100 : priceTotal);

      return {
        id: lineItem.item.id,
        title: lineItem.item.title,
        price: priceRupees,
        quantity: lineItem.quantity,
        // The line item carries the image captured at checkout; fall back to the
        // catalog record so an older order without one still shows a picture.
        imageUrl: lineItem.item.image_url || catalogProd?.image_url || undefined,
        category: catalogProd?.category,
        merchant,
        eligibility,
        existingReturn,
      };
    });

    const primaryMerchant = items[0]?.merchant || "ACP Mart India";
    const totalAmountRupees = items.reduce((sum, item) => sum + item.price * item.quantity, 0);

    const hasAnyReturnRequest = items.some((item) => item.existingReturn != null);
    const hasEligibleItem = items.some((item) => item.eligibility.eligible && !item.existingReturn);

    const returnWindowDaysRemaining = Math.max(0, RETURN_WINDOW_DAYS - simulatedAgeDays);

    let categoryGroup: InboxOrder["categoryGroup"] = "closed";
    let status: InboxOrder["status"] = "delivered";
    let statusLabel = "Delivered";
    let attentionReason: string | undefined;

    if (isLateDelivery) {
      categoryGroup = "needsAttention";
      status = "delayed";
      statusLabel = "Delivery Delayed";
      attentionReason = "Delivery estimate passed — shipment is running late.";
    } else if (isShippedInTransit) {
      categoryGroup = "arriving";
      status = "shipped";
      statusLabel = `Arriving by ${deliveryEstimateDate}`;
    } else if (isDelivered) {
      if (hasAnyReturnRequest) {
        categoryGroup = "closed";
        status = "delivered";
        statusLabel = "Return/Exchange Processing";
      } else if (hasEligibleItem && returnWindowDaysRemaining <= 2 && returnWindowDaysRemaining > 0) {
        categoryGroup = "needsAttention";
        status = "delivered";
        statusLabel = `Return Window Closes in ${returnWindowDaysRemaining} Day${returnWindowDaysRemaining === 1 ? "" : "s"}`;
        attentionReason = `Return window closes in ${returnWindowDaysRemaining} day${returnWindowDaysRemaining === 1 ? "" : "s"}. Act soon if you need a return or size exchange.`;
      } else if (hasEligibleItem && returnWindowDaysRemaining > 2) {
        categoryGroup = "returnable";
        status = "delivered";
        statusLabel = `Eligible for Return (${returnWindowDaysRemaining} days remaining)`;
      } else {
        categoryGroup = "closed";
        status = "delivered";
        statusLabel = "Delivered (Return Window Closed)";
      }
    } else {
      categoryGroup = "arriving";
      status = "processing";
      statusLabel = "Order Placed";
    }

    const order: InboxOrder = {
      id: session.id,
      status,
      statusLabel,
      createdAt,
      deliveryEstimateDate,
      deliveryDaysRemaining,
      merchant: primaryMerchant,
      shippingAddress: session.shipping?.address ? `${session.shipping.name || ""}, ${session.shipping.address}, ${session.shipping.city || ""}`.trim() : undefined,
      items,
      totals: session.totals,
      totalAmountRupees,
      categoryGroup,
      attentionReason,
      returnWindowDaysRemaining,
      rawSession: session,
    };

    if (categoryGroup === "needsAttention") needsAttention.push(order);
    else if (categoryGroup === "arriving") arriving.push(order);
    else if (categoryGroup === "returnable") returnable.push(order);
    else closed.push(order);
  }

  return {
    arriving,
    needsAttention,
    returnable,
    closed,
    summary: {
      totalOrders: rawStored.length,
      arrivingCount: arriving.length,
      needsAttentionCount: needsAttention.length,
      returnableCount: returnable.length,
      closedCount: closed.length,
    },
  };
}
