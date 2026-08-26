import type { Product } from "@/lib/domain/product";
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/domain/checkout/types";

export const DEMO_BUYER = {
  email: "shopper@acpmart.in",
  first_name: "Chat",
  last_name: "Shopper",
} as const;

async function readSession(response: Response): Promise<UcpCheckoutSession> {
  const session = (await response.json()) as UcpCheckoutSession;
  if (!response.ok) {
    const fail = session.messages?.find((message) => message.type === "error");
    throw new Error(fail?.content || "Checkout request failed.");
  }
  return session;
}

export async function createCheckoutSession(product: Product, quantity = 1) {
  const response = await fetch("/api/ucp/checkout-sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      line_items: [{ item: { id: product.id }, quantity }],
      buyer: DEMO_BUYER,
      products: [product],
    }),
  });
  if (!response.ok) {
    throw new Error("Failed to create checkout session.");
  }
  return (await response.json()) as UcpCheckoutSession;
}

export async function completeCheckoutSession(id: string, payment?: RazorpayPaymentProof) {
  const response = await fetch(`/api/ucp/checkout-sessions/${id}/complete`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payment ?? {}),
  });
  return readSession(response);
}

export async function cancelCheckoutSession(id: string) {
  await fetch(`/api/ucp/checkout-sessions/${id}/cancel`, { method: "POST" });
}
