import { getProductById } from "@/lib/catalog";
import { FREE_DELIVERY_MIN_RUPEES, STANDARD_SHIPPING_RUPEES } from "@/lib/india";
import {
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

function ucpMeta() {
  return {
    version: UCP_VERSION,
    capabilities: {
      "dev.ucp.shopping.checkout": [{ version: UCP_VERSION }],
    },
    payment_handlers: {
      "dev.ucp.mock_payment": [
        {
          id: "mock_payment",
          version: UCP_VERSION,
          spec: "https://ucp.dev/specs/mock",
            available_instruments: [{ type: "upi" }, { type: "card" }, { type: "cod" }],
            config: { supported_tokens: ["success_token"], currency: "INR", country: "IN" },
        },
      ],
    },
  };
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

export function createCheckout(
  inputs: UcpLineItemInput[],
  buyer: UcpBuyer | undefined,
  origin: string
): { status: number; body: UcpCheckoutSession | Record<string, unknown> } {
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
  store().set(id, { session });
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

export function completeCheckout(id: string) {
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

  existing.session.status = "completed";
  existing.session.messages = [
    {
      type: "info",
      code: "order_placed",
      content:
        "Order placed (demo). Pay with UPI, card, or COD. Prices include GST. No charge was made.",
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
