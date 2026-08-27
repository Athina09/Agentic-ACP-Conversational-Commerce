import { formatINR } from "@/lib/domain/market";
import { shortProductTitle } from "@/lib/domain/product-title";
import type { UcpCheckoutSession } from "@/lib/domain/checkout/types";

export function sessionAmount(session: UcpCheckoutSession, type: string): number | undefined {
  const row = session.totals.find((entry) => entry.type === type);
  if (typeof row?.amount !== "number") return undefined;
  return row.amount / 100;
}

function paymentMethod(session: UcpCheckoutSession) {
  if (session.razorpay) return "Razorpay (UPI, card, or netbanking)";
  if (session.ucp.payment_handlers["dev.ucp.mock_payment"]) {
    return "UPI, card, or COD (demo)";
  }
  return "the merchant payment handler";
}

export function checkoutRecapCopy(
  session: UcpCheckoutSession,
  deliveryEstimate?: string
): { reply: string; followUps: string[] } {
  const total = sessionAmount(session, "total");
  const items = session.line_items
    .map((item) => {
      const lineTotal = item.totals.find((entry) => entry.type === "total")?.amount;
      const name = shortProductTitle(item.item.title);
      if (typeof lineTotal !== "number") return `${item.quantity}× ${name}`;
      return `${item.quantity}× ${name} (${formatINR(lineTotal / 100)})`;
    })
    .join(", ");

  if (total == null) {
    return {
      reply: "I'm checking the total with the merchant before we go further — I won't guess a number.",
      followUps: ["Try again", "Cancel"],
    };
  }

  if (session.budgetCheck && !session.budgetCheck.withinBudget) {
    const { overage, total: totalAmount, constraint, qualifiedShippingOption } = session.budgetCheck;
    const limitStr = formatINR(constraint.value);
    const overageStr = formatINR(overage);
    const totalStr = formatINR(totalAmount);

    if (qualifiedShippingOption) {
      return {
        reply: `This comes to ${totalStr} with shipping — ${overageStr} over your ${limitStr} limit. Want ${qualifiedShippingOption.name.toLowerCase()} instead, or see other options?`,
        followUps: [`Use ${qualifiedShippingOption.name}`, "See other options", "Cancel"],
      };
    }

    return {
      reply: `This comes to ${totalStr} with shipping — ${overageStr} over your ${limitStr} limit. No shipping option brings this under ${limitStr}. Would you like to raise your budget limit or see other items?`,
      followUps: ["Raise limit", "See other items", "Cancel"],
    };
  }

  const delivery = deliveryEstimate?.replace(/^get it in\s+/i, "").trim() || "the listing estimate";
  const fail = session.messages.find((message) => message.type === "error");
  if (fail) {
    return {
      reply: `${fail.content} Checkout is ${session.status}. I can retry or pick another item.`,
      followUps: ["Try again", "Show another option", "Cancel"],
    };
  }

  return {
    reply: `${items}. Total ${formatINR(total)} from the merchant. Delivery ${delivery}. Pay with ${paymentMethod(session)}. Confirm to place this order.`,
    followUps: ["Yes, pay", "Change item", "Cancel"],
  };
}

export function orderPlacedCopy(session: UcpCheckoutSession) {
  const total = sessionAmount(session, "total");
  const productName = shortProductTitle(session.line_items[0]?.item.title || "Item");
  const paymentId = (session.payment?.instruments?.[0] as { payment_id?: string } | undefined)
    ?.payment_id;

  if (total == null) {
    return {
      lastOrder: `${productName} (${session.id})`,
      reply: `Order ${session.id} is placed. I'm checking the charged amount with the merchant.`,
      followUps: ["Track delivery", "Shop another item", "That's all"],
    };
  }

  return {
    lastOrder: `${productName} (${formatINR(total)}, ${session.id})`,
    reply: paymentId
      ? `Paid — ${productName} (Order #${session.id}, payment ${paymentId}) for ${formatINR(total)}. The merchant will send it next.`
      : `Order confirmed — ${productName} (Order #${session.id}) for ${formatINR(total)}. Pay with UPI or COD on delivery.`,
    followUps: ["Track delivery", "Shop another item", "That's all"],
  };
}
