import { getProductById } from "@/lib/catalog";
import { FREE_DELIVERY_MIN_RUPEES, STANDARD_SHIPPING_RUPEES, STORE_NAME } from "@/lib/india";
import {
  createRazorpayOrder,
  razorpayConfigured,
  razorpayPublicKeyId,
  verifyRazorpaySignature,
} from "@/lib/payments/razorpay";
import {
  type RazorpayPaymentProof,
  type StoredCheckout,
  type UcpBuyer,
  type UcpCheckoutSession,
  type UcpLineItem,
  type UcpLineItemInput,
  type UcpMessage,
  UCP_CURRENCY,
  UCP_VERSION,
} from "@/lib/ucp/types";

type GlobalUcp = typeof globalThis & {
  __ucpSessions?: Map<string, StoredCheckout>;
};

function store() {
  const g = globalThis as GlobalUcp;
  if (!g.__ucpSessions) {
    g.__ucpSessions = new Map();
  }
  return g.__ucpSessions;
}

function rupeesToMinor(rupees: number) {
  return Math.round(rupees * 100);
}

function newId(prefix: string) {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}

function ucpMeta(): UcpCheckoutSession["ucp"] {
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
    },
    payment_handlers,
  } satisfies UcpCheckoutSession["ucp"];
}

function buildLineItems(inputs: UcpLineItemInput[]): {
  lineItems: UcpLineItem[];
  messages: UcpMessage[];
} {
  const lineItems: UcpLineItem[] = [];
  const messages: UcpMessage[] = [];

  inputs.forEach((input, index) => {
    const productId = input.item?.id;
    const quantity = Number(input.quantity);

    if (!productId || !Number.isInteger(quantity) || quantity < 1) {
      messages.push({
        type: "error",
        code: "invalid",
        path: `$.line_items[${index}]`,
        content: "Each line item needs item.id and a quantity of 1 or more.",
        severity: "recoverable",
      });
      return;
    }

    const product = getProductById(productId);
    if (!product) {
      messages.push({
        type: "error",
        code: "not_found",
        path: `$.line_items[${index}].item.id`,
        content: `Unknown product '${productId}'.`,
        severity: "recoverable",
      });
      return;
    }

    if (product.stock <= 0) {
      messages.push({
        type: "error",
        code: "out_of_stock",
        path: `$.line_items[${index}]`,
        content: `${product.name} is out of stock.`,
        severity: "recoverable",
      });
      return;
    }

    if (quantity > product.stock) {
      messages.push({
        type: "error",
        code: "insufficient_stock",
        path: `$.line_items[${index}].quantity`,
        content: `Only ${product.stock} of ${product.name} available.`,
        severity: "recoverable",
      });
      return;
    }

    const unit = rupeesToMinor(product.price);
    const subtotal = unit * quantity;
    lineItems.push({
      id: input.id || newId("li"),
      item: {
        id: product.id,
        title: product.name,
        price: unit,
        image_url: product.image_url,
      },
      quantity,
      totals: [
        { type: "subtotal", amount: subtotal },
        { type: "total", amount: subtotal },
      ],
    });
  });

  return { lineItems, messages };
}

function decorateSession(
  id: string,
  lineItems: UcpLineItem[],
  messages: UcpMessage[],
  buyer: UcpBuyer | undefined,
  origin: string,
  statusOverride?: UcpCheckoutSession["status"]
): UcpCheckoutSession {
  const subtotal = lineItems.reduce((sum, item) => {
    const total = item.totals.find((entry) => entry.type === "total");
    return sum + (total?.amount ?? 0);
  }, 0);
  const freeDeliveryMin = rupeesToMinor(FREE_DELIVERY_MIN_RUPEES);
  const shipping = subtotal >= freeDeliveryMin ? 0 : rupeesToMinor(STANDARD_SHIPPING_RUPEES);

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
    links: [{ type: "terms_of_service", url: `${origin}/` }],
    payment: { instruments: [] },
    continue_url: origin,
  };
}

export async function createCheckout(
  inputs: UcpLineItemInput[],
  buyer: UcpBuyer | undefined,
  origin: string
): Promise<{ status: number; body: UcpCheckoutSession | Record<string, unknown> }> {
  const { lineItems, messages } = buildLineItems(inputs);

  if (lineItems.length === 0) {
    return {
      status: 200,
      body: {
        ucp: { version: UCP_VERSION, status: "error" },
        messages:
          messages.length > 0
            ? messages.map((message) => ({
                ...message,
                severity: "unrecoverable" as const,
              }))
            : [
                {
                  type: "error",
                  code: "invalid",
                  content: "No purchasable line items were provided.",
                  severity: "unrecoverable",
                },
              ],
        continue_url: origin,
      },
    };
  }

  const id = newId("chk");
  const session = decorateSession(id, lineItems, messages, buyer, origin);
  const totalPaise = session.totals.find((entry) => entry.type === "total")?.amount ?? 0;
  let razorpayOrderId: string | undefined;

  if (razorpayConfigured() && session.status === "ready_for_complete") {
    try {
      const listed = session.line_items[0]?.item;
      const listedProduct = listed?.id ? getProductById(listed.id) : undefined;
      const merchant = listedProduct?.merchant || STORE_NAME;
      const title = listed?.title || "ACP order";
      const order = await createRazorpayOrder({
        amountPaise: totalPaise,
        receipt: id,
        notes: {
          ucp_session_id: id,
          merchant,
          product: title.slice(0, 120),
          shipping_address: "44 A, Original Well Street, Sattur",
        },
      });
      razorpayOrderId = order.id;
      const keyId = razorpayPublicKeyId();
      if (keyId) {
        session.razorpay = {
          keyId,
          orderId: order.id,
          amount: order.amount,
          currency: order.currency || "INR",
          name: merchant,
          description: `${title} · Sold by ${merchant} · ${STORE_NAME}`,
          image: listedProduct?.image_url || listed?.image_url,
          notes: {
            ucp_session_id: id,
            merchant,
            product: title.slice(0, 120),
            source: listedProduct?.source || "acp",
            store: STORE_NAME,
            shipping_address: "44 A, Original Well Street, Sattur",
          },
          prefill: {
            name:
              [buyer?.first_name, buyer?.last_name].filter(Boolean).join(" ") ||
              buyer?.full_name ||
              "Chat Shopper",
            email: buyer?.email || "shopper@acpmart.in",
            contact: "9999999999",
          },
        };
      }
    } catch (error) {
      session.status = "incomplete";
      session.messages.push({
        type: "error",
        code: "payment_unavailable",
        content:
          error instanceof Error
            ? error.message
            : "Payment could not start. Check Razorpay keys and try again.",
        severity: "recoverable",
      });
    }
  }

  store().set(id, { session, razorpayOrderId });
  return { status: 201, body: session };
}

export function getCheckout(id: string) {
  return store().get(id)?.session;
}

export function updateCheckout(
  id: string,
  inputs: UcpLineItemInput[],
  buyer: UcpBuyer | undefined,
  origin: string
) {
  const existing = store().get(id);
  if (!existing) return null;
  if (existing.session.status === "completed" || existing.session.status === "canceled") {
    return existing.session;
  }

  const { lineItems, messages } = buildLineItems(inputs);
  const session = decorateSession(id, lineItems, messages, buyer, origin);
  store().set(id, { session });
  return session;
}

export function completeCheckout(id: string, payment?: RazorpayPaymentProof) {
  const existing = store().get(id);
  if (!existing) return null;

  if (existing.session.status === "completed") {
    return existing.session;
  }

  if (existing.session.status !== "ready_for_complete") {
    existing.session.messages.push({
      type: "error",
      code: "not_ready",
      content: "Checkout is not ready to complete. Add a buyer email and valid items.",
      severity: "recoverable",
    });
    return existing.session;
  }

  if (existing.razorpayOrderId) {
    if (
      !payment?.razorpay_order_id ||
      !payment.razorpay_payment_id ||
      !payment.razorpay_signature
    ) {
      existing.session.messages.push({
        type: "error",
        code: "payment_required",
        content: "Complete payment before placing this order.",
        severity: "recoverable",
      });
      return existing.session;
    }
    if (payment.razorpay_order_id !== existing.razorpayOrderId) {
      existing.session.messages.push({
        type: "error",
        code: "payment_mismatch",
        content: "Razorpay order does not match this checkout session.",
        severity: "recoverable",
      });
      return existing.session;
    }
    if (!verifyRazorpaySignature(payment)) {
      existing.session.messages.push({
        type: "error",
        code: "payment_invalid",
        content: "Razorpay signature could not be verified.",
        severity: "recoverable",
      });
      return existing.session;
    }
    existing.session.payment = {
      instruments: [
        {
          type: "razorpay_test",
          payment_id: payment.razorpay_payment_id,
          order_id: payment.razorpay_order_id,
        },
      ],
    };
  }

  existing.session.status = "completed";
  existing.session.messages = [
    {
      type: "info",
      code: "order_placed",
      content: existing.razorpayOrderId
        ? `Order placed. Payment ${payment?.razorpay_payment_id} received.`
        : "Order placed (demo). Pay with UPI, card, or COD. Prices include GST. No charge was made.",
      severity: "recoverable",
    },
  ];
  return existing.session;
}

export function cancelCheckout(id: string) {
  const existing = store().get(id);
  if (!existing) return null;
  if (existing.session.status === "completed") {
    return existing.session;
  }
  existing.session.status = "canceled";
  existing.session.messages = [
    {
      type: "info",
      code: "canceled",
      content: "Checkout session canceled.",
      severity: "recoverable",
    },
  ];
  return existing.session;
}
