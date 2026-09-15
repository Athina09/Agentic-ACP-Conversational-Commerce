export const UCP_VERSION = "2026-04-08";
export const UCP_CURRENCY = "INR";

export type UcpCheckoutStatus =
  | "incomplete"
  | "ready_for_complete"
  | "completed"
  | "canceled";

export type UcpMessage = {
  type: "error" | "warning" | "info";
  code: string;
  path?: string;
  content: string;
  severity: "recoverable" | "unrecoverable";
};

export type UcpBuyer = {
  email?: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
};

export type UcpShipping = {
  name?: string;
  address?: string;
  city?: string;
  postal_code?: string;
  country?: string;
};

export type UcpLineItemInput = {
  id?: string;
  item: { id: string };
  quantity: number;
};

export type UcpLineItem = {
  id: string;
  item: {
    id: string;
    title: string;
    price: number;
    image_url?: string;
  };
  quantity: number;
  totals: { type: string; amount: number }[];
};

import type { BudgetConstraint } from "@/lib/agent/budget-constraint";
import type { BudgetCheckResult } from "@/lib/checkout/budget-guardrail";

export type UcpCheckoutSession = {
  ucp: {
    version: string;
    capabilities: Record<string, { version: string }[]>;
    payment_handlers: Record<string, unknown[]>;
  };
  id: string;
  status: UcpCheckoutStatus;
  messages: UcpMessage[];
  currency: string;
  line_items: UcpLineItem[];
  totals: { type: string; amount: number }[];
  buyer?: UcpBuyer;
  shipping?: UcpShipping;
  links: { type: string; url: string }[];
  payment: { instruments: unknown[] };
  continue_url?: string;
  budgetConstraint?: BudgetConstraint;
  budgetCheck?: BudgetCheckResult;
  razorpay?: {
    keyId: string;
    orderId: string;
    amount: number;
    currency: string;
    name: string;
    description: string;
    image?: string;
    notes?: Record<string, string>;
    prefill: { name?: string; email?: string; contact?: string };
  };
};

export type RazorpayPaymentProof = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

export type StoredCheckout = {
  session: UcpCheckoutSession;
  razorpayOrderId?: string;
  budgetConstraint?: BudgetConstraint;
  /** Epoch ms the checkout was completed. Set once, when status flips to "completed". */
  completedAt?: number;
  fulfillment?: { shippedAt?: number; deliveredAt?: number; estimatedDeliveryAt?: number };
};
