import { attachRazorpayOrder } from "@/lib/infrastructure/ucp/attach-razorpay";
import { decorateSession } from "@/lib/application/checkout/session-build";
import { checkoutSessionStore } from "@/lib/infrastructure/ucp/session-store";
import { buildLineItems, newCheckoutId } from "@/lib/application/checkout/line-items";
import {
  type RazorpayPaymentProof,
  type UcpBuyer,
  type UcpCheckoutSession,
  type UcpLineItemInput,
  type UcpShipping,
  UCP_VERSION,
} from "@/lib/domain/checkout/types";
import { verifyRazorpaySignature } from "@/lib/infrastructure/payments/razorpay";
import { checkBudgetCompliance } from "@/lib/checkout/budget-guardrail";
import type { BudgetConstraint } from "@/lib/agent/budget-constraint";

const store = checkoutSessionStore;

export async function createCheckout(
  inputs: UcpLineItemInput[],
  buyer: UcpBuyer | undefined,
  origin: string,
  budgetConstraint?: BudgetConstraint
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

  const id = newCheckoutId("chk");
  const session = decorateSession(id, lineItems, messages, buyer, origin);
  if (budgetConstraint) {
    session.budgetConstraint = budgetConstraint;
    session.budgetCheck = checkBudgetCompliance(session, budgetConstraint);
  }

  const razorpayOrderId = await attachRazorpayOrder(session, buyer);
  await store().set(id, { session, razorpayOrderId, budgetConstraint });
  return { status: 201, body: session };
}

export async function getCheckout(id: string) {
  const existing = await store().get(id);
  if (!existing) return null;
  const session = existing.session;
  const constraint = existing.budgetConstraint ?? session.budgetConstraint;
  if (constraint) {
    session.budgetConstraint = constraint;
    session.budgetCheck = checkBudgetCompliance(session, constraint);
  }
  return session;
}

export async function updateCheckout(
  id: string,
  inputs: UcpLineItemInput[] | undefined,
  buyer: UcpBuyer | undefined,
  origin: string,
  shipping?: UcpShipping,
  budgetConstraint?: BudgetConstraint
) {
  const existing = await store().get(id);
  if (!existing) return null;
  if (existing.session.status === "completed" || existing.session.status === "canceled") {
    return existing.session;
  }

  const rebuilt = inputs?.length
    ? buildLineItems(inputs)
    : { lineItems: existing.session.line_items, messages: [] as typeof existing.session.messages };
  const session = decorateSession(
    id,
    rebuilt.lineItems,
    rebuilt.messages,
    buyer ?? existing.session.buyer,
    origin,
    undefined,
    shipping ?? existing.session.shipping
  );
  session.shipping = shipping ?? existing.session.shipping;

  const constraint = budgetConstraint ?? existing.budgetConstraint ?? existing.session.budgetConstraint;
  if (constraint) {
    session.budgetConstraint = constraint;
    session.budgetCheck = checkBudgetCompliance(session, constraint);
  }

  await store().set(id, { session, razorpayOrderId: existing.razorpayOrderId, budgetConstraint: constraint });
  return session;
}

export async function completeCheckout(id: string, payment?: RazorpayPaymentProof) {
  const existing = await store().get(id);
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
    await store().set(id, existing);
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
      await store().set(id, existing);
      return existing.session;
    }
    if (payment.razorpay_order_id !== existing.razorpayOrderId) {
      existing.session.messages.push({
        type: "error",
        code: "payment_mismatch",
        content: "Razorpay order does not match this checkout session.",
        severity: "recoverable",
      });
      await store().set(id, existing);
      return existing.session;
    }
    if (!verifyRazorpaySignature(payment)) {
      existing.session.messages.push({
        type: "error",
        code: "payment_invalid",
        content: "Razorpay signature could not be verified.",
        severity: "recoverable",
      });
      await store().set(id, existing);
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
  await store().set(id, existing);
  return existing.session;
}

export async function cancelCheckout(id: string) {
  const existing = await store().get(id);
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
  await store().set(id, existing);
  return existing.session;
}
