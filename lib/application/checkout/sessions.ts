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
import { emitProtocolTrace } from "@/lib/infrastructure/protocol/trace";
import { phaseFromUcpStatus } from "@/lib/infrastructure/protocol/phase";

function sessionTracePayload(session: UcpCheckoutSession) {
  return {
    id: session.id,
    status: session.status,
    currency: session.currency,
    line_items: session.line_items.map((item) => ({
      id: item.id,
      item: { id: item.item.id, title: item.item.title, price: item.item.price },
      quantity: item.quantity,
    })),
    totals: session.totals,
    buyer: session.buyer ? { email: session.buyer.email, first_name: session.buyer.first_name } : undefined,
    ucp: {
      version: session.ucp.version,
      capabilities: Object.keys(session.ucp.capabilities ?? {}),
      payment_handlers: Object.keys(session.ucp.payment_handlers ?? {}),
    },
    messages: session.messages,
  };
}

function emitSessionState(session: UcpCheckoutSession, label: string, phase = phaseFromUcpStatus(session.status)) {
  emitProtocolTrace({
    channel: "ucp",
    kind: "state",
    path: `/checkout_sessions/${session.id}`,
    label,
    phase: phase ?? undefined,
    payload: {
      id: session.id,
      status: session.status,
      protocol: phase,
    },
  });
}

const store = checkoutSessionStore;

export async function createCheckout(
  inputs: UcpLineItemInput[],
  buyer: UcpBuyer | undefined,
  origin: string,
  budgetConstraint?: BudgetConstraint
): Promise<{ status: number; body: UcpCheckoutSession | Record<string, unknown> }> {
  emitProtocolTrace({
    channel: "ucp",
    kind: "http",
    method: "POST",
    path: "/checkout_sessions",
    direction: "request",
    phase: "AWAITING_CONFIRMATION",
    label: "POST /checkout_sessions",
    payload: { line_items: inputs, buyer },
  });
  const { lineItems, messages } = buildLineItems(inputs);

  if (lineItems.length === 0) {
    const body = {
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
    };
    emitProtocolTrace({
      channel: "ucp",
      kind: "http",
      method: "POST",
      path: "/checkout_sessions",
      status: 200,
      direction: "response",
      label: "POST /checkout_sessions · error",
      payload: body,
    });
    return { status: 200, body };
  }

  const id = newCheckoutId("chk");
  const session = decorateSession(id, lineItems, messages, buyer, origin);
  if (budgetConstraint) {
    session.budgetConstraint = budgetConstraint;
    session.budgetCheck = checkBudgetCompliance(session, budgetConstraint);
  }

  const razorpayOrderId = await attachRazorpayOrder(session, buyer);
  await store().set(id, { session, razorpayOrderId, budgetConstraint });
  emitProtocolTrace({
    channel: "ucp",
    kind: "http",
    method: "POST",
    path: "/checkout_sessions",
    status: 201,
    direction: "response",
    phase: "AWAITING_CONFIRMATION",
    label: "POST /checkout_sessions · 201",
    payload: sessionTracePayload(session),
  });
  emitSessionState(session, "AWAITING_CONFIRMATION", "AWAITING_CONFIRMATION");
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

  const rebuilt = inputs !== undefined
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

  const sameAmount = session.totals.find((entry) => entry.type === "total")?.amount === existing.session.totals.find((entry) => entry.type === "total")?.amount;
  let razorpayOrderId = existing.razorpayOrderId;
  if (sameAmount && existing.session.razorpay && session.status === "ready_for_complete") {
    session.razorpay = { ...existing.session.razorpay,
      prefill: { ...existing.session.razorpay.prefill, email: session.buyer?.email, name: session.buyer?.full_name || [session.buyer?.first_name, session.buyer?.last_name].filter(Boolean).join(" ") },
      notes: { ...existing.session.razorpay.notes, shipping_address: [session.shipping?.address, session.shipping?.city, session.shipping?.postal_code].filter(Boolean).join(", ") },
    };
  } else {
    razorpayOrderId = await attachRazorpayOrder(session, session.buyer);
  }
  await store().set(id, { session, razorpayOrderId, budgetConstraint: constraint });
  return session;
}

export async function completeCheckout(id: string, payment?: RazorpayPaymentProof) {
  const existing = await store().get(id);
  emitProtocolTrace({
    channel: "ucp",
    kind: "http",
    method: "POST",
    path: `/checkout_sessions/${id}/complete`,
    direction: "request",
    phase: existing ? "CONFIRMED" : undefined,
    label: "POST /checkout_sessions/:id/complete",
    payload: {
      session_id: id,
      payment: payment
        ? {
            razorpay_order_id: payment.razorpay_order_id,
            razorpay_payment_id: payment.razorpay_payment_id,
            razorpay_signature: payment.razorpay_signature ? "[present]" : undefined,
          }
        : {},
    },
  });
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

  const constraint = existing.budgetConstraint ?? existing.session.budgetConstraint;
  if (constraint && !checkBudgetCompliance(existing.session, constraint).withinBudget) {
    existing.session.messages = [{ type: "error", code: "over_budget", content: "This checkout exceeds your budget. Adjust the basket before completing payment.", severity: "recoverable" }];
    await store().set(id, existing);
    return existing.session;
  }

  if (!existing.razorpayOrderId) {
    existing.session.messages = [{ type: "error", code: "payment_unavailable", content: "Payment is unavailable. No order has been placed and no charge has been made.", severity: "recoverable" }];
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
  existing.completedAt = Date.now();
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
  emitSessionState(existing.session, "AWAITING_CONFIRMATION → CONFIRMED", "CONFIRMED");
  emitProtocolTrace({
    channel: "ucp",
    kind: "http",
    method: "POST",
    path: `/checkout_sessions/${id}/complete`,
    status: 200,
    direction: "response",
    phase: "COMPLETED",
    label: "POST /checkout_sessions/:id/complete · 200",
    payload: sessionTracePayload(existing.session),
  });
  emitSessionState(existing.session, "CONFIRMED → COMPLETED", "COMPLETED");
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
  emitProtocolTrace({
    channel: "ucp",
    kind: "http",
    method: "POST",
    path: `/checkout_sessions/${id}/cancel`,
    status: 200,
    direction: "response",
    label: "POST /checkout_sessions/:id/cancel · 200",
    payload: sessionTracePayload(existing.session),
  });
  return existing.session;
}
