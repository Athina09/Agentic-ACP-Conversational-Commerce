import type { UcpCheckoutSession } from "@/lib/domain/checkout/types";
import { checkReturnEligibility } from "@/lib/returns/eligibility";
import { getReturnStore, newReturnId } from "@/lib/returns/return-store";
import type { ExchangeDetails, ReturnEligibility, ReturnRequest, ReturnType } from "@/lib/returns/types";
import { formatINR } from "@/lib/domain/market";

export interface CreateReturnInput {
  orderId: string;
  itemId: string;
  reason: string;
  type: ReturnType;
  exchangeDetails?: ExchangeDetails;
  session?: UcpCheckoutSession | null;
  simulatedAgeDays?: number;
}

export interface ProcessReturnResult {
  request: ReturnRequest | null;
  eligibility: ReturnEligibility;
  error?: string;
  instructions?: string;
}

export async function createReturnRequest(input: CreateReturnInput): Promise<ProcessReturnResult> {
  const { orderId, itemId, reason, type, exchangeDetails, session, simulatedAgeDays } = input;

  // 1. Check Return Eligibility
  const eligibility = checkReturnEligibility(orderId, itemId, session, simulatedAgeDays);

  if (!eligibility.eligible || !session) {
    return {
      request: null,
      eligibility,
      error: eligibility.reason || "This order/item is not eligible for return or exchange.",
    };
  }

  // 2. Find target line item
  const lineItem = session.line_items.find(
    (li) => li.item.id === itemId || li.id === itemId || li.item.title.toLowerCase().includes(itemId.toLowerCase())
  );

  if (!lineItem) {
    return {
      request: null,
      eligibility: { eligible: false, reason: `Item '${itemId}' not found in order.` },
      error: `Item '${itemId}' not found in order #${orderId}.`,
    };
  }

  const lineTotal = lineItem.totals.find((t) => t.type === "total")?.amount ?? (lineItem.item.price * lineItem.quantity);
  const priceRupees = Math.round(lineTotal / 100);

  // 3. For Exchanges: Validate replacement request
  if (type === "exchange") {
    if (!exchangeDetails || (!exchangeDetails.desiredSize && !exchangeDetails.desiredColor && !exchangeDetails.desiredVariant)) {
      return {
        request: null,
        eligibility: { eligible: false, reason: "Exchange request requires desired size, color, or variant." },
        error: "Please specify which size, color, or variant you would like for the exchange.",
      };
    }
  }

  // 4. Generate Instructions
  let instructions = "";
  if (type === "return") {
    instructions = `You'll get a full refund of ${formatINR(priceRupees)} to your original payment method within 5–7 business days once we receive the item at our warehouse. Pickup will be scheduled within 24 hours.`;
  } else {
    const variantDesc = exchangeDetails?.desiredSize
      ? `Size ${exchangeDetails.desiredSize}`
      : exchangeDetails?.desiredColor
        ? `Color ${exchangeDetails.desiredColor}`
        : exchangeDetails?.desiredVariant || "Replacement item";
    instructions = `${variantDesc} will ship within 2 business days once we receive your return pickup. No extra charge will be billed.`;
  }

  const id = newReturnId("ret");
  const request: ReturnRequest = {
    id,
    orderId,
    itemId: lineItem.item.id,
    itemTitle: lineItem.item.title,
    itemImageUrl: lineItem.item.image_url,
    price: priceRupees,
    quantity: lineItem.quantity,
    reason,
    type,
    exchangeDetails,
    status: "approved",
    createdAt: Date.now(),
    refundAmount: type === "return" ? priceRupees : undefined,
    instructions,
  };

  // 5. Store Request
  await getReturnStore().set(id, request);

  return {
    request,
    eligibility,
    instructions,
  };
}
