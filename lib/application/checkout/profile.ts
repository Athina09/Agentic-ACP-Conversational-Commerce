import { UCP_VERSION } from "@/lib/domain/checkout/types";

export function buildBusinessProfile(origin: string) {
  return {
    ucp: {
      version: UCP_VERSION,
      services: {
        "dev.ucp.shopping": [
          {
            version: UCP_VERSION,
            spec: "https://ucp.dev/2026-04-08/specification/overview",
            transport: "rest",
            endpoint: `${origin}/api/ucp`,
            schema:
              "https://ucp.dev/2026-04-08/services/shopping/rest.openapi.json",
          },
        ],
      },
      capabilities: {
        "dev.ucp.shopping.catalog.search": [
          {
            version: UCP_VERSION,
            spec: "https://ucp.dev/2026-04-08/specification/catalog/search",
            schema: "https://ucp.dev/2026-04-08/schemas/shopping/catalog.json",
            endpoint: `${origin}/api/ucp/catalog/search`,
          },
        ],
        "dev.ucp.shopping.catalog.lookup": [
          {
            version: UCP_VERSION,
            spec: "https://ucp.dev/2026-04-08/specification/catalog/lookup",
            schema: "https://ucp.dev/2026-04-08/schemas/shopping/catalog.json",
            endpoint: `${origin}/api/ucp/catalog/lookup`,
          },
        ],
        "dev.ucp.shopping.checkout": [
          {
            version: UCP_VERSION,
            spec: "https://ucp.dev/2026-04-08/specification/checkout",
            schema: "https://ucp.dev/2026-04-08/schemas/shopping/checkout.json",
            endpoint: `${origin}/api/ucp/checkout-sessions`,
          },
        ],
        "dev.ucp.shopping.discounts": [
          {
            version: UCP_VERSION,
            spec: "https://ucp.dev/specs/discounts",
            endpoint: `${origin}/api/ucp/discounts`,
          },
        ],
      },
      payment_handlers: {
        "com.razorpay.standard_checkout": [
          {
            id: "razorpay_test",
            version: UCP_VERSION,
            spec: "https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/",
            available_instruments: [{ type: "upi" }, { type: "card" }, { type: "netbanking" }],
            config: { mode: "test", currency: "INR", country: "IN" },
          },
        ],
        "dev.ucp.mock_payment": [
          {
            id: "mock_payment",
            version: UCP_VERSION,
            spec: "https://ucp.dev/specs/mock",
            available_instruments: [
              { type: "upi" },
              { type: "card" },
              { type: "cod" },
            ],
            config: { supported_tokens: ["success_token"], currency: "INR", country: "IN" },
          },
        ],
      },
    },
    merchant: {
      name: "ACP Mart India",
      url: origin,
      country: "IN",
      currency: "INR",
    },
  };
}
