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

export async function getOrderInbox(): Promise<OrderInboxResult> {
  const store = checkoutSessionStore();
  const rawStored: StoredCheckout[] = [];

  if (typeof store.values === "function") {
    const all = await store.values();
    // An order is a checkout the shopper actually paid for (Razorpay -> "completed").
    // Half-finished carts ("incomplete" / "ready_for_complete") are not orders.
    rawStored.push(
      ...all.filter((item) => item?.session && item.session.status === "completed" && !item.session.id.startsWith("chk_demo"))
    );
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

    const createdAt = stored.completedAt ?? 0;
    const deliveredAt = stored.fulfillment?.deliveredAt;
    const simulatedAgeDays = deliveredAt ? Math.max(0, Math.floor((now - deliveredAt) / dayMs)) : 0;
    const isDelivered = Boolean(deliveredAt);
    const isShippedInTransit = !isDelivered && Boolean(stored.fulfillment?.shippedAt);
    const estimatedAt = stored.fulfillment?.estimatedDeliveryAt;
    const isLateDelivery = !isDelivered && Boolean(estimatedAt && estimatedAt < now);
    const deliveryDateObj = new Date(estimatedAt ?? now);
    const deliveryEstimateDate = estimatedAt ? deliveryDateObj.toLocaleDateString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }) : "Awaiting seller update";
    const deliveryDaysRemaining = Math.max(0, Math.ceil((deliveryDateObj.getTime() - now) / dayMs));

    // Process line items with EXISTING checkReturnEligibility function
    const items: InboxOrderItem[] = session.line_items.map((lineItem) => {
      const catalogProd = getProductById(lineItem.item.id);
      const merchant =
        catalogProd?.merchant ||
        catalogProd?.ships_from ||
        (session.id.includes("amazon") ? "Amazon" : session.id.includes("flipkart") ? "Flipkart" : "ACP Mart India");

      // REUSE existing checkReturnEligibility function
      const eligibility = isDelivered ? checkReturnEligibility(
        session.id,
        lineItem.item.id,
        session,
        simulatedAgeDays
      ) : { eligible: false, reason: "Returns become available after delivery is confirmed." };

      const existingReturn = existingReturns.find(
        (r) => r.orderId === session.id && (r.itemId === lineItem.item.id || r.itemId === lineItem.id)
      ) || null;

      const priceTotal = lineItem.totals.find((t) => t.type === "total")?.amount ?? (lineItem.item.price * lineItem.quantity);
      const priceRupees = priceTotal / 100 / Math.max(1, lineItem.quantity);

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
    const totalAmountRupees = (session.totals.find((total) => total.type === "total")?.amount ?? session.line_items.reduce((sum, line) => sum + line.item.price * line.quantity, 0)) / 100;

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
