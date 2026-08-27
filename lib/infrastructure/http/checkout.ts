import type { Product } from "@/lib/domain/product";
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/domain/checkout/types";
import type { BudgetConstraint } from "@/lib/agent/budget-constraint";

export const DEMO_BUYER = {
  email: "shopper@acpmart.in",
  first_name: "Chat",
  last_name: "Shopper",
} as const;

async function readSession(response: Response): Promise<UcpCheckoutSession> {
  const session = (await response.json()) as UcpCheckoutSession & { ucp?: { status?: string } };
  const fail = session.messages?.find((message) => message.type === "error");
  if (!response.ok || session.ucp?.status === "error" || !session.line_items?.length) {
    throw new Error(fail?.content || "Checkout request failed.");
  }
  return session;
}

export async function createCheckoutSession(
  product: Product,
  quantity = 1,
  budgetConstraint?: BudgetConstraint
) {
  const response = await fetch("/api/ucp/checkout-sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      line_items: [{ item: { id: product.id }, quantity }],
      buyer: DEMO_BUYER,
      products: [product],
      budgetConstraint,
    }),
  });
  return readSession(response);
}

export async function createBundleCheckoutSession(
  items: { product: Product; quantity?: number }[],
  budgetConstraint?: BudgetConstraint
) {
  const line_items = items.map((i) => ({
    item: { id: i.product.id },
    quantity: i.quantity ?? 1,
  }));
  const products = items.map((i) => i.product);

  const response = await fetch("/api/ucp/checkout-sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      line_items,
      buyer: DEMO_BUYER,
      products,
      budgetConstraint,
    }),
  });
  return readSession(response);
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
