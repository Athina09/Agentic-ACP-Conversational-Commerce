"use client";

import { useState } from "react";
import type { MutableRefObject } from "react";
import type { Product, SelectedProduct } from "@/lib/domain/product";
import {
  cancelCheckoutSession,
  completeCheckoutSession,
  createCheckoutSession,
  createBundleCheckoutSession,
} from "@/lib/infrastructure/http/checkout";
import { activeThread, patchActiveThread } from "@/lib/infrastructure/persistence/shop-store";
import { rememberPurchase } from "@/lib/domain/shopping/profile";
import { extractBrand } from "@/lib/domain/shopping/search-query";
import { sessionAmount } from "@/lib/application/protocol/checkout-copy";
import type { ShopStore } from "@/lib/domain/chat/store";
import { nextMessageId, withoutPlaceholders } from "@/lib/domain/chat/thread-messages";
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/domain/checkout/types";
import type { BudgetConstraint } from "@/lib/agent/budget-constraint";
import { checkoutRecapCopy, orderPlacedCopy } from "@/lib/application/protocol/checkout-copy";

type ShopCommit = {
  storeRef: MutableRefObject<ShopStore>;
  commit: (next: ShopStore) => ShopStore;
  pushAssistant: (patch: { reply?: string; error?: string; followUps?: string[] }) => void;
};

export function useCheckout(shop: ShopCommit) {
  const [session, setSession] = useState<UcpCheckoutSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [paymentRequested, setPaymentRequested] = useState(false);

  function clear() {
    setSession(null);
    setPaymentRequested(false);
  }

  function requestPayment() {
    if (!session) return;
    setPaymentRequested(true);
  }

  function clearPaymentRequest() {
    setPaymentRequested(false);
  }

  async function startFor(product: Product, quantity = 1, budgetConstraint?: BudgetConstraint) {
    setLoading(true);
    setPaymentRequested(false);
    try {
      const next = await createCheckoutSession(product, quantity, budgetConstraint);
      setSession(next);
      const copy = checkoutRecapCopy(
        next,
        product.eta ? product.eta.replace(/^in\s+/i, "") : undefined
      );
      shop.pushAssistant({ reply: copy.reply, followUps: copy.followUps });
      return next;
    } catch (err: unknown) {
      shop.pushAssistant({
        error:
          err instanceof Error
            ? err.message
            : "Checkout session could not be created. Retry or pick another item.",
      });
      return null;
    } finally {
      setLoading(false);
    }
  }

  async function startBundleFor(items: { product: Product; quantity?: number }[], budgetConstraint?: BudgetConstraint) {
    setLoading(true);
    setPaymentRequested(false);
    try {
      const next = await createBundleCheckoutSession(items, budgetConstraint);
      setSession(next);
      const copy = checkoutRecapCopy(next);
      shop.pushAssistant({ reply: copy.reply, followUps: copy.followUps });
    } catch (err: unknown) {
      shop.pushAssistant({
        error:
          err instanceof Error
            ? err.message
            : "Bundle checkout session could not be created. Retry or try again.",
      });
    } finally {
      setLoading(false);
    }
  }


  async function confirm(_selected: SelectedProduct | null, payment?: RazorpayPaymentProof) {
    if (!session) return false;
    setLoading(true);
    try {
      const completed = await completeCheckoutSession(session.id, payment);
      if (completed.status !== "completed") {
        const fail = completed.messages.find((message) => message.type === "error");
        shop.pushAssistant({
          error: fail?.content || "Payment did not complete. Retry or try another method.",
        });
        setSession(completed);
        return false;
      }
      const copy = orderPlacedCopy(completed);
      if (shop.storeRef.current) {
        const patched = patchActiveThread(shop.storeRef.current, {
          lastOrder: copy.lastOrder,
          messages: [
            ...withoutPlaceholders(activeThread(shop.storeRef.current).messages),
            {
              id: nextMessageId("bot"),
              role: "assistant",
              reply: copy.reply,
              followUps: copy.followUps,
            },
          ],
        });
        const line = completed.line_items[0];
        const lineTotal = line?.totals?.find((row) => row.type === "total")?.amount;
        const price =
          sessionAmount(completed, "total") ??
          (typeof lineTotal === "number" ? lineTotal / 100 : 0);
        shop.commit({
          ...patched,
          profile: line
            ? rememberPurchase(patched.profile, {
                id: line.item.id,
                name: line.item.title,
                price,
                at: Date.now(),
                brand: extractBrand(line.item.title),
              })
            : patched.profile,
        });
      }
      setSession(null);
      setPaymentRequested(false);
      return true;
    } catch (err: unknown) {
      shop.pushAssistant({
        error:
          err instanceof Error
            ? err.message
            : "Payment failed. Retry, or try a different payment method.",
      });
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function cancel() {
    if (!session) return;
    try {
      await cancelCheckoutSession(session.id);
    } catch {
      shop.pushAssistant({
        error: "Cancel request did not go through. You can still pick another item.",
      });
    } finally {
      setSession(null);
      setPaymentRequested(false);
    }
  }

  return {
    session,
    setSession,
    loading,
    paymentRequested,
    startFor,
    startBundleFor,
    confirm,
    cancel,
    clear,
    requestPayment,
    clearPaymentRequest,
  };
}

