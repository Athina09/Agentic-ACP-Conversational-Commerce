"use client";

import { useRef, useState } from "react";
import type { MutableRefObject } from "react";
import type { Product, SelectedProduct } from "@/lib/domain/product";
import {
  cancelCheckoutSession,
  completeCheckoutSession,
  createCheckoutSession,
  createBundleCheckoutSession,
} from "@/lib/infrastructure/http/checkout";
import { patchThread } from "@/lib/infrastructure/persistence/shop-store";
import { rememberPurchase } from "@/lib/domain/shopping/profile";
import { extractBrand } from "@/lib/domain/shopping/search-query";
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
  const operationRef = useRef(0);
  const busyRef = useRef(false);
  const [session, setSession] = useState<UcpCheckoutSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [paymentRequested, setPaymentRequested] = useState(false);

  function clear() {
    operationRef.current += 1;
    busyRef.current = false;
    setLoading(false);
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
    if (busyRef.current) return null;
    busyRef.current = true;
    const operation = ++operationRef.current;
    const threadId = shop.storeRef.current.activeId;
    setLoading(true);
    setPaymentRequested(false);
    try {
      const next = await createCheckoutSession(product, quantity, budgetConstraint);
      if (operation !== operationRef.current || shop.storeRef.current.activeId !== threadId) return null;
      setSession(next);
      const copy = checkoutRecapCopy(
        next,
        product.eta ? product.eta.replace(/^in\s+/i, "") : undefined
      );
      shop.pushAssistant({ reply: copy.reply, followUps: copy.followUps });
      return next;
    } catch (err: unknown) {
      if (operation !== operationRef.current || shop.storeRef.current.activeId !== threadId) return null;
      shop.pushAssistant({
        error:
          err instanceof Error
            ? err.message
            : "Checkout session could not be created. Retry or pick another item.",
      });
      return null;
    } finally {
      if (operation === operationRef.current) { busyRef.current = false; setLoading(false); }
    }
  }

  async function startBundleFor(items: { product: Product; quantity?: number }[], budgetConstraint?: BudgetConstraint) {
    if (busyRef.current) return null;
    busyRef.current = true;
    const operation = ++operationRef.current;
    const threadId = shop.storeRef.current.activeId;
    setLoading(true);
    setPaymentRequested(false);
    try {
      const next = await createBundleCheckoutSession(items, budgetConstraint);
      if (operation !== operationRef.current || shop.storeRef.current.activeId !== threadId) return null;
      setSession(next);
      const copy = checkoutRecapCopy(next);
      shop.pushAssistant({ reply: copy.reply, followUps: copy.followUps });
    } catch (err: unknown) {
      if (operation !== operationRef.current || shop.storeRef.current.activeId !== threadId) return null;
      shop.pushAssistant({
        error:
          err instanceof Error
            ? err.message
            : "Bundle checkout session could not be created. Retry or try again.",
      });
    } finally {
      if (operation === operationRef.current) { busyRef.current = false; setLoading(false); }
    }
  }


  async function confirm(_selected: SelectedProduct | null, payment?: RazorpayPaymentProof) {
    if (!session || busyRef.current) return false;
    busyRef.current = true;
    const operation = ++operationRef.current;
    const threadId = shop.storeRef.current.activeId;
    setLoading(true);
    try {
      const completed = await completeCheckoutSession(session.id, payment);
      if (completed.status !== "completed") {
        if (operation !== operationRef.current || shop.storeRef.current.activeId !== threadId) return false;
        const fail = completed.messages.find((message) => message.type === "error");
        shop.pushAssistant({
          error: fail?.content || "Payment did not complete. Retry or try another method.",
        });
        setSession(completed);
        return false;
      }
      const copy = orderPlacedCopy(completed);
      const originThread = shop.storeRef.current.threads.find((thread) => thread.id === threadId);
      if (originThread) {
        const patched = patchThread(shop.storeRef.current, threadId, {
          lastOrder: copy.lastOrder,
          messages: [
            ...withoutPlaceholders(originThread.messages),
            {
              id: nextMessageId("bot"),
              role: "assistant",
              reply: copy.reply,
              followUps: copy.followUps,
            },
          ],
        });
        const profile = completed.line_items.reduce((memory, line) => rememberPurchase(memory, {
          id: line.item.id,
          name: line.item.title,
          price: (line.totals.find((row) => row.type === "total")?.amount ?? line.item.price * line.quantity) / 100,
          at: Date.now(),
          brand: extractBrand(line.item.title),
        }), patched.profile);
        shop.commit({ ...patched, profile });
      }
      if (operation === operationRef.current) { setSession(null); setPaymentRequested(false); }
      return true;
    } catch (err: unknown) {
      if (operation !== operationRef.current || shop.storeRef.current.activeId !== threadId) return false;
      shop.pushAssistant({
        error:
          err instanceof Error
            ? err.message
            : "Payment failed. Retry, or try a different payment method.",
      });
      return false;
    } finally {
      if (operation === operationRef.current) { busyRef.current = false; setLoading(false); }
    }
  }

  async function cancel() {
    if (!session) return false;
    try {
      await cancelCheckoutSession(session.id);
      setSession(null);
      setPaymentRequested(false);
      return true;
    } catch {
      shop.pushAssistant({
        error: "Cancel request did not go through. You can still pick another item.",
      });
      return false;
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

