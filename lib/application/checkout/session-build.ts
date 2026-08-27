import { FREE_DELIVERY_MIN_RUPEES, STANDARD_SHIPPING_RUPEES } from "@/lib/domain/market";
import { razorpayConfigured, razorpayPublicKeyId } from "@/lib/infrastructure/payments/razorpay";
import { rupeesToMinor } from "@/lib/application/checkout/line-items";
import {
  type UcpBuyer,
  type UcpCheckoutSession,
  type UcpLineItem,
  type UcpMessage,
  type UcpShipping,
  UCP_CURRENCY,
  UCP_VERSION,
} from "@/lib/domain/checkout/types";

export function ucpMeta(): UcpCheckoutSession["ucp"] {
  const razorpayOn = razorpayConfigured();
  const keyId = razorpayPublicKeyId();
  const payment_handlers: Record<string, unknown[]> =
    razorpayOn && keyId
      ? {
          "com.razorpay.standard_checkout": [
            {
              id: "razorpay_test",
              version: UCP_VERSION,
              spec: "https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/",
              available_instruments: [{ type: "upi" }, { type: "card" }, { type: "netbanking" }],
              config: { mode: "test", currency: "INR", country: "IN", key_id: keyId },
            },
          ],
        }
      : {
          "dev.ucp.mock_payment": [
            {
              id: "mock_payment",
              version: UCP_VERSION,
              spec: "https://ucp.dev/specs/mock",
              available_instruments: [{ type: "upi" }, { type: "card" }, { type: "cod" }],
              config: { supported_tokens: ["success_token"], currency: "INR", country: "IN" },
            },
          ],
        };
  return {
    version: UCP_VERSION,
    capabilities: {
      "dev.ucp.shopping.checkout": [{ version: UCP_VERSION }],
      "dev.ucp.shopping.discounts": [{ version: UCP_VERSION }],
    },
    payment_handlers,
  } satisfies UcpCheckoutSession["ucp"];
}

export function decorateSession(
  id: string,
  lineItems: UcpLineItem[],
  messages: UcpMessage[],
  buyer: UcpBuyer | undefined,
  origin: string,
  statusOverride?: UcpCheckoutSession["status"],
  shippingInfo?: UcpShipping
): UcpCheckoutSession {
  const subtotal = lineItems.reduce((sum, item) => {
    const total = item.totals.find((entry) => entry.type === "total");
    return sum + (total?.amount ?? 0);
  }, 0);
  const freeDeliveryMin = rupeesToMinor(FREE_DELIVERY_MIN_RUPEES);
  const isFreeShipping = shippingInfo?.name?.toLowerCase().includes("free");
  const shipping = isFreeShipping ? 0 : subtotal >= freeDeliveryMin ? 0 : rupeesToMinor(STANDARD_SHIPPING_RUPEES);

  const nextMessages = [...messages];
  if (!buyer?.email) {
    nextMessages.push({
      type: "error",
      code: "missing",
      path: "$.buyer.email",
      content: "Buyer email is required",
      severity: "recoverable",
    });
  }

  let status: UcpCheckoutSession["status"] = "incomplete";
  if (statusOverride) {
    status = statusOverride;
  } else if (lineItems.length > 0 && buyer?.email && nextMessages.length === 0) {
    status = "ready_for_complete";
  }

  return {
    ucp: ucpMeta(),
    id,
    status,
    messages: nextMessages,
    currency: UCP_CURRENCY,
    line_items: lineItems,
    totals: [
      { type: "subtotal", amount: subtotal },
      { type: "shipping", amount: shipping },
      { type: "tax", amount: 0 },
      { type: "total", amount: subtotal + shipping },
    ],
    buyer,
    shipping: shippingInfo,
    links: [{ type: "terms_of_service", url: `${origin}/` }],
    payment: { instruments: [] },
    continue_url: origin,
  };
}
