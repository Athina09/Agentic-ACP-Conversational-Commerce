"use client";

import { useCallback, useState } from "react";
import type { Product } from "@/lib/domain/product";
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/domain/checkout/types";
import {
  cancelCheckoutSession,
  completeCheckoutSession,
  createBundleCheckoutSession,
  createCheckoutSession,
} from "@/lib/infrastructure/http/checkout";

export type GuidedCheckoutStage = "idle" | "loading" | "confirm" | "paying" | "done" | "error";

/**
 * Minimal checkout for the guided-search surface — reuses the same UCP session +
 * Razorpay flow as chat (`createCheckoutSession` → `CheckoutConfirm` → Razorpay →
 * `completeCheckoutSession`) without the chat store / transcript coupling.
 */
export function useGuidedCheckout() {
  const [stage, setStage] = useState<GuidedCheckoutStage>("idle");
  const [session, setSession] = useState<UcpCheckoutSession | null>(null);
  const [product, setProduct] = useState<Product | null>(null);
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(async (p: Product, quantity = 1) => {
    setProduct(p);
    setError(null);
    setSession(null);
    setStage("loading");
    try {
      const next = await createCheckoutSession(p, quantity);
      setSession(next);
      setStage("confirm");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start checkout.");
      setStage("error");
    }
  }, []);

  /** Check out several items at once (a bundle) in one UCP session. */
  const startBundle = useCallback(async (products: Product[]) => {
    if (products.length === 0) return;
    setProduct(products[0]);
    setError(null);
    setSession(null);
    setStage("loading");
    try {
      const next = await createBundleCheckoutSession(products.map((p) => ({ product: p, quantity: 1 })));
      setSession(next);
      setStage("confirm");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start checkout.");
      setStage("error");
    }
  }, []);

  const confirm = useCallback(
    async (payment?: RazorpayPaymentProof) => {
      if (!session) return;
      setStage("paying");
      setError(null);
      try {
        const completed = await completeCheckoutSession(session.id, payment);
        setSession(completed);
        if (completed.status === "completed") {
          setStage("done");
        } else {
          const fail = completed.messages?.find((m) => m.type === "error");
          setError(fail?.content || "Payment did not complete. Retry or try another method.");
          setStage("confirm");
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Payment failed. Retry, or try another method.");
        setStage("confirm");
      }
    },
    [session]
  );

  const close = useCallback(() => {
    if (session && stage !== "done") {
      void cancelCheckoutSession(session.id).catch(() => undefined);
    }
    setStage("idle");
    setSession(null);
    setProduct(null);
    setError(null);
  }, [session, stage]);

  return { stage, session, product, error, setSession, start, startBundle, confirm, close };
}
