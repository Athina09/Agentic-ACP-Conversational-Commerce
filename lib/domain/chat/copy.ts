import { formatINR } from "@/lib/domain/market";

export function orderConfirmationCopy(input: {
  productName: string;
  totalAmount: number;
  orderId: string;
  paymentId?: string;
}) {
  const { productName, totalAmount, orderId, paymentId } = input;
  return {
    lastOrder: `${productName} (${formatINR(totalAmount)}, ${orderId})`,
    reply: paymentId
      ? `Paid — ${productName} (Order #${orderId}, payment ${paymentId}) for ${formatINR(totalAmount)}.`
      : `Order confirmed — ${productName} (Order #${orderId}) for ${formatINR(
          totalAmount
        )}. Pay with UPI or COD on delivery.`,
    followUps: ["Track delivery", "Shop another item", "That's all"],
  };
}

export function comparePicksReply(names: string[]) {
  if (names.length === 1) {
    return `I’ve added ${names[0]} to compare. Tap Compare on another card to put them side by side.`;
  }
  return `Here’s a side-by-side of these ${names.length} picks. Tap Compare on a card to add or remove one.`;
}
