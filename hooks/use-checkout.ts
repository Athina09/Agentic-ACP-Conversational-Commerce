"use client";

import { useState } from "react";
import type { SelectedProduct } from "@/components/product/types";
import { orderConfirmationCopy } from "@/lib/chat/copy";
import {
  cancelCheckoutSession,
  completeCheckoutSession,
  createCheckoutSession,
} from "@/lib/client/checkout-api";
import { shortProductTitle } from "@/lib/product-title";
import {
  activeThread,
  patchActiveThread,
  type ShopStore,
} from "@/lib/chat/shop-memory";
import { nextMessageId, withoutPlaceholders } from "@/lib/chat/thread-messages";
import type { Product } from "@/lib/catalog";
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/ucp/types";
import type { MutableRefObject } from "react";

type ShopCommit = {
  storeRef: MutableRefObject<ShopStore | null>;
  commit: (next: ShopStore) => ShopStore;
  pushAssistant: (patch: { reply?: string; error?: string; followUps?: string[] }) => void;
};

export function useCheckout(shop: ShopCommit) {
  const [session, setSession] = useState<UcpCheckoutSession | null>(null);
  const [loading, setLoading] = useState(false);

  function clear() {
    setSession(null);
  }

  async function startFor(product: Product, quantity = 1) {
    setLoading(true);
    try {
      setSession(await createCheckoutSession(product, quantity));
    } catch (err: unknown) {
      shop.pushAssistant({
        error: err instanceof Error ? err.message : "Error starting checkout session.",
      });
    } finally {
      setLoading(false);
    }
  }

  async function confirm(selected: SelectedProduct | null, payment?: RazorpayPaymentProof) {
    if (!session) return false;
    setLoading(true);
    try {
      const completed = await completeCheckoutSession(session.id, payment);
      const totalObj = completed.totals?.find((t) => t.type === "total");
      const totalAmount = totalObj ? totalObj.amount / 100 : selected?.product.price || 0;
      const productName = selected ? shortProductTitle(selected.product.name) : "Item";
      const paymentId =
        payment?.razorpay_payment_id ||
        (completed.payment?.instruments?.[0] as { payment_id?: string } | undefined)?.payment_id;
      const copy = orderConfirmationCopy({
        productName,
        totalAmount,
        orderId: completed.id,
        paymentId,
      });
      if (shop.storeRef.current) {
        shop.commit(
          patchActiveThread(shop.storeRef.current, {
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
          })
        );
      }
      setSession(null);
      return true;
    } catch (err: unknown) {
      shop.pushAssistant({
        error: err instanceof Error ? err.message : "Failed to complete checkout.",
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
      // Ignore cancel network error
    } finally {
      setSession(null);
    }
  }

  return { session, loading, startFor, confirm, cancel, clear };
}
