"use client";

import { useState } from "react";
import { rememberProducts, type Product } from "@/lib/catalog";
import { comparePicksReply } from "@/lib/chat/copy";
import {
  wantsCompare,
  wantsFirstItem,
  wantsPayNow,
  wantsSameAsLastTime,
  wantsSuitPick,
  wantsToStop,
} from "@/lib/chat/intents";
import { postChat } from "@/lib/client/chat-api";
import { friendlyError } from "@/lib/product-title";
import {
  activeThread,
  followUpConstraints,
  historyWindow,
  memoryNotes,
  patchActiveThread,
  picksFromCandidates,
} from "@/lib/chat/shop-memory";
import {
  historyTurns,
  lastShopCandidates,
  nextMessageId,
  uniqueProducts,
  withoutPlaceholders,
} from "@/lib/chat/thread-messages";
import type { useCheckout } from "@/hooks/use-checkout";
import type { useProductCompare } from "@/hooks/use-product-compare";
import type { useProductSelection } from "@/hooks/use-product-selection";
import type { useShopStore } from "@/hooks/use-shop-store";
import type { useSpeech } from "@/hooks/use-speech";

type ChatControllerDeps = {
  shop: ReturnType<typeof useShopStore>;
  speech: ReturnType<typeof useSpeech>;
  selection: ReturnType<typeof useProductSelection>;
  compare: ReturnType<typeof useProductCompare>;
  checkout: ReturnType<typeof useCheckout>;
};

export function useChatController({ shop, speech, selection, compare, checkout }: ChatControllerDeps) {
  const [pending, setPending] = useState(false);

  function pickProduct(product: Product) {
    checkout.clear();
    selection.choose(product);
  }

  async function checkoutProduct(product: Product) {
    pickProduct(product);
    await checkout.startFor(product, 1);
  }

  async function handleSend(utterance: string) {
    const text = utterance.trim();
    if (!text || pending || !shop.storeRef.current) return;
    speech.arm();
    const snapshot = shop.storeRef.current;
    const thread = activeThread(snapshot);
    const previous = followUpConstraints(snapshot, text);

    if (wantsSameAsLastTime(text)) {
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

    if (wantsSuitPick(text) || wantsFirstItem(text)) {
      const lastShop = lastShopCandidates(thread.messages);
      const product = wantsFirstItem(text)
        ? lastShop[0]?.product
        : (lastShop.find((candidate) => candidate.suitsYou) ?? lastShop[0])?.product;
      if (product) pickProduct(product);
    }

    if (wantsPayNow(text)) {
      const lastShop = lastShopCandidates(thread.messages);
      const product =
        selection.selectedProduct?.product ||
        (lastShop.find((candidate) => candidate.suitsYou) ?? lastShop[0])?.product;
      if (product) {
        await checkoutProduct(product);
        return;
      }
    }

    if (checkout.session && !wantsPayNow(text)) {
      checkout.clear();
    }

    if (wantsCompare(text)) {
      const lastShop = lastShopCandidates(thread.messages);
      const unique = uniqueProducts(lastShop.map((candidate) => candidate.product));
      if (unique.length > 0) {
        compare.openWith(unique);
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

    if (wantsToStop(text)) {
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
      if (candidates.length > 0) {
        rememberProducts(candidates.map((candidate) => candidate.product));
      }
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
                  reply: data.reply,
                  followUps: data.followUps,
                }
              : message
          ),
        })
      );
      speech.maybeSpeak(data.reply);
    } catch (error) {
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
      setPending(false);
    }
  }

  return { pending, handleSend, pickProduct, checkoutProduct };
}
