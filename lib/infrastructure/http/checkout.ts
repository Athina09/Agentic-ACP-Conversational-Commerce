import type { Product } from "@/lib/domain/product";
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/domain/checkout/types";
import type { BudgetConstraint } from "@/lib/agent/budget-constraint";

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
  const response = await fetch(`/api/ucp/checkout-sessions/${id}/cancel`, { method: "POST" });
  const session = await readSession(response);
  if (session.status !== "canceled") throw new Error("This checkout could not be canceled. It may already be completed.");
  return session;
}
