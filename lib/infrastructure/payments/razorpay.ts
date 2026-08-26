import { createHmac } from "crypto";
import type { RazorpayPaymentProof } from "@/lib/domain/checkout/types";

export type { RazorpayPaymentProof };

const ORDERS_URL = "https://api.razorpay.com/v1/orders";

export type RazorpayOrder = {
  id: string;
  amount: number;
  currency: string;
  receipt?: string;
  status?: string;
};

function credentials() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return null;
  if (!keyId.startsWith("rzp_test_")) {
    throw new Error("Live Razorpay keys are not enabled in this app.");
  }
  return { keyId, keySecret };
}

export function razorpayConfigured(): boolean {
  try {
    return credentials() !== null;
  } catch {
    return false;
  }
}

export function razorpayPublicKeyId(): string | null {
  try {
    return credentials()?.keyId ?? null;
  } catch {
    return null;
  }
}

function basicAuth(keyId: string, keySecret: string) {
  return `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
}

export async function createRazorpayOrder(input: {
  amountPaise: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<RazorpayOrder> {
  const creds = credentials();
  if (!creds) {
    throw new Error("Razorpay keys are not set.");
  }
  if (!Number.isInteger(input.amountPaise) || input.amountPaise < 100) {
    throw new Error("Amount must be at least ₹1.");
  }

  const response = await fetch(ORDERS_URL, {
    method: "POST",
    headers: {
      Authorization: basicAuth(creds.keyId, creds.keySecret),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: input.amountPaise,
      currency: "INR",
      receipt: input.receipt.slice(0, 40),
      notes: input.notes ?? {},
    }),
  });

  const data = (await response.json()) as RazorpayOrder & { error?: { description?: string } };
  if (!response.ok || !data.id) {
    throw new Error(data.error?.description || "Payment order could not be created.");
  }
  return data;
}

export function verifyRazorpaySignature(proof: RazorpayPaymentProof): boolean {
  const creds = credentials();
  if (!creds) return false;
  const payload = `${proof.razorpay_order_id}|${proof.razorpay_payment_id}`;
  const expected = createHmac("sha256", creds.keySecret).update(payload).digest("hex");
  return expected === proof.razorpay_signature;
}
