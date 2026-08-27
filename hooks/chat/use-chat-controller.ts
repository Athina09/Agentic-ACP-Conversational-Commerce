"use client";

import { useReducer, useRef, useState } from "react";
import type { Product } from "@/lib/domain/product";
import { comparePicksReply } from "@/lib/domain/chat/copy";
import { friendlyError } from "@/lib/domain/chat/errors";
import { classifyIntent } from "@/lib/domain/chat/intent-classify";
import { transition, type ConversationState } from "@/lib/domain/chat/conversation-state";
import { postChat } from "@/lib/infrastructure/http/chat";
import { followUpConstraints, historyWindow, memoryNotes, picksFromCandidates } from "@/lib/application/chat/memory";
import { activeThread, patchActiveThread } from "@/lib/infrastructure/persistence/shop-store";
import {
  historyTurns,
  lastShopCandidates,
  nextMessageId,
  uniqueProducts,
  withoutPlaceholders,
} from "@/lib/domain/chat/thread-messages";
import type { useCheckout } from "@/hooks/checkout/use-checkout";
import type { useProductCompare } from "@/hooks/product/use-product-compare";
import type { useProductSelection } from "@/hooks/product/use-product-selection";
import type { useShopStore } from "@/hooks/chat/use-shop-store";
import type { useSpeech } from "@/hooks/chat/use-speech";

type ChatControllerDeps = {
  shop: ReturnType<typeof useShopStore>;
  speech: ReturnType<typeof useSpeech>;
  selection: ReturnType<typeof useProductSelection>;
  compare: ReturnType<typeof useProductCompare>;
  checkout: ReturnType<typeof useCheckout>;
};

export function useChatController({ shop, speech, selection, compare, checkout }: ChatControllerDeps) {
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const queuedRef = useRef<string | null>(null);
  const [conversation, dispatch] = useReducer(transition, "idle" as ConversationState);

  function pickProduct(product: Product) {
    checkout.clear();
    selection.choose(product);
    dispatch({ type: "PRODUCT_SELECTED", productId: product.id });
  }

  async function checkoutProduct(product: Product) {
    pickProduct(product);
    const live = shop.storeRef.current;
    const thread = live ? activeThread(live) : null;
    const constraintVal = thread?.previous?.maxPrice ?? live?.profile?.lastConstraints?.maxPrice;
    const budgetConstraint = constraintVal
      ? { type: "budget_max" as const, value: constraintVal, currency: "INR", statedAt: Date.now() }
      : undefined;
    await checkout.startFor(product, 1, budgetConstraint);
    dispatch({ type: "CHECKOUT_STARTED", sessionId: product.id });
    dispatch({ type: "CONFIRMATION_REQUESTED" });
  }

  function appendUser(text: string) {
    const live = shop.storeRef.current;
    if (!live) return;
    const current = activeThread(live);
    shop.commit(
      patchActiveThread(live, {
        messages: [...withoutPlaceholders(current.messages), { id: nextMessageId("user"), role: "user", text }],
      })
    );
  }

  async function handleSend(utterance: string) {
    const text = utterance.trim();
    if (!text || !shop.storeRef.current) return;
    if (pendingRef.current) {
      queuedRef.current = text;
      return;
    }
    speech.arm();
    const snapshot = shop.storeRef.current;
    const thread = activeThread(snapshot);
    const previous = followUpConstraints(snapshot, text);
    const intent = classifyIntent(text);
    dispatch({ type: "USER_MESSAGE", text });

    if (intent.type === "same_as_last_time") {
      const original =
        previous?.rawUtterance.split(";")[0]?.trim() ||
        snapshot.profile.lastConstraints?.rawUtterance.split(";")[0]?.trim() ||
        previous?.searchQuery ||
        snapshot.profile.lookingFor;
      if (original && original.toLowerCase() !== text.toLowerCase()) {
        await handleSend(original);
        return;
      }
    }

    if (intent.type === "suit_pick" || intent.type === "first_item") {
      const lastShop = lastShopCandidates(thread.messages);
      const product = intent.type === "first_item"
        ? lastShop[0]?.product
        : (lastShop.find((candidate) => candidate.suitsYou) ?? lastShop[0])?.product;
      if (product) pickProduct(product);
    }

    if (checkout.session && (intent.type === "confirm_purchase" || intent.type === "pay_now")) {
      appendUser(text);
      dispatch({ type: "PAYMENT_STARTED" });
      checkout.requestPayment();
      return;
    }

    if (intent.type === "pay_now") {
      const lastShop = lastShopCandidates(thread.messages);
      const product =
        selection.selectedProduct?.product ||
        (lastShop.find((candidate) => candidate.suitsYou) ?? lastShop[0])?.product;
      if (product) {
        appendUser(text);
        await checkoutProduct(product);
        return;
      }
    }

    if (checkout.session && intent.type !== "confirm_purchase") {
      if (intent.type === "stop") {
        await checkout.cancel();
      } else if (
        intent.type === "shop" ||
        intent.type === "shop_follow_up" ||
        intent.type === "compare" ||
        intent.type === "first_item" ||
        intent.type === "suit_pick"
      ) {
        checkout.clear();
      }
    }

    if (intent.type === "compare") {
      const lastShop = lastShopCandidates(thread.messages);
      const unique = uniqueProducts(lastShop.map((candidate) => candidate.product));
      if (unique.length > 0) {
        compare.openWith(unique);
        dispatch({ type: "COMPARE_OPENED" });
        shop.commit(
          patchActiveThread(snapshot, {
            messages: [
              ...withoutPlaceholders(thread.messages),
              { id: nextMessageId("user"), role: "user", text },
              {
                id: nextMessageId("bot"),
                role: "assistant",
                reply: comparePicksReply(unique.map((product) => product.name)),
                followUps: ["I'll take the one that suits me", "Something better", "That’s all"],
              },
            ],
          })
        );
        return;
      }
    }

    if (intent.type === "stop") {
      shop.commit(
        patchActiveThread(snapshot, {
          messages: [
            ...withoutPlaceholders(thread.messages),
            { id: nextMessageId("user"), role: "user", text },
            {
              id: nextMessageId("bot"),
              role: "assistant",
              reply: "Perfect. I’ll keep this chat in the sidebar — open it anytime.",
            },
          ],
        })
      );
      return;
    }

    const loadingId = nextMessageId("load");
    pendingRef.current = true;
    setPending(true);
    shop.commit(
      patchActiveThread(snapshot, {
        messages: [
          ...withoutPlaceholders(thread.messages),
          { id: nextMessageId("user"), role: "user", text },
          { id: loadingId, role: "loading" },
        ],
      })
    );

    try {
      const live = shop.storeRef.current;
      const data = await postChat({
        utterance: text,
        personalityId: thread.personalityId || "chatgpt",
        previous,
        history: historyTurns(thread.messages, historyWindow(snapshot)),
        memory: memoryNotes(live),
      });

      const candidates = data.candidates ?? [];
      dispatch(
        candidates.length > 0
          ? { type: "RESULTS_LOADED", count: candidates.length }
          : { type: "NO_RESULTS" }
      );
      const current = shop.storeRef.current;
      if (!current) return;
      shop.commit(
        patchActiveThread(current, {
          previous: data.constraints,
          ...(candidates.length > 0 ? { lastPicks: picksFromCandidates(candidates) } : {}),
          ...(data.constraints?.productNoun
            ? { lookingFor: data.constraints.searchQuery || data.constraints.productNoun }
            : {}),
          messages: activeThread(current).messages.map((message) =>
            message.id === loadingId
              ? {
                  id: loadingId,
                  role: "assistant" as const,
                  constraints: data.constraints,
                  candidates,
                  bundle: (data as { bundle?: any }).bundle,
                  returnRequest: (data as { returnRequest?: any }).returnRequest,
                  reply: data.reply,
                  followUps: data.followUps,
                }


              : message
          ),
        })
      );
      speech.maybeSpeak(data.reply);
    } catch (error) {
      dispatch({ type: "ERROR", message: error instanceof Error ? error.message : "chat failed" });
      const current = shop.storeRef.current;
      if (!current) return;
      shop.commit(
        patchActiveThread(current, {
          messages: activeThread(current).messages.map((message) =>
            message.id === loadingId
              ? {
                  id: loadingId,
                  role: "assistant" as const,
                  error: friendlyError(
                    error instanceof Error
                      ? error.message
                      : "I lost the shop for a second. Send that again?"
                  ),
                }
              : message
          ),
        })
      );
    } finally {
      pendingRef.current = false;
      setPending(false);
      const queued = queuedRef.current;
      queuedRef.current = null;
      if (queued) void handleSend(queued);
    }
  }

  return { pending, handleSend, pickProduct, checkoutProduct, conversation };
}
