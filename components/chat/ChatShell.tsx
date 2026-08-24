"use client";

import { useEffect, useRef, useState } from "react";
import { ChatInput } from "@/components/chat/ChatInput";
import { ChatMessageList } from "@/components/chat/ChatMessageList";
import type { ChatMessage } from "@/components/chat/types";
import { ProductCompareModal } from "@/components/product/ProductCompareModal";
import { ProductDetailModal } from "@/components/product/ProductDetailModal";
import type { SelectedProduct } from "@/components/product/types";
import type { Candidate } from "@/lib/agent/candidates";
import type { ConstraintSet } from "@/lib/agent/intent-parser";
import { getProductById, rememberProducts, type Product } from "@/lib/catalog";
import type { UcpCheckoutSession } from "@/lib/ucp/types";
import {
  clearShopMemory,
  loadShopMemory,
  memoryNotes,
  picksFromCandidates,
  saveShopMemory,
  type ShopMemory,
} from "@/lib/chat/shop-memory";
import { formatINR } from "@/lib/india";

const GREETING: ChatMessage = {
  id: "greet",
  role: "assistant",
  reply: "What are you shopping for?",
  followUps: [
    "Amul milk",
    "Women’s kurti under 500",
    "Cotton kurta for Diwali under 2000",
    "Formal shoes for an interview under 4000",
  ],
};

let nextId = 0;
function id() {
  nextId += 1;
  return `msg-${nextId}`;
}

function getDefaultVariants(product: Product): Record<string, string> {
  const initial: Record<string, string> = {};
  if (product.variants && product.variants.length > 0) {
    for (const v of product.variants) {
      if (v.options && v.options.length > 0) {
        initial[v.type] = v.options[0];
      }
    }
  }
  return initial;
}

function wantsFirstItem(utterance: string) {
  return /^(i('?ll)? take the first|the first one|add (the )?first|checkout the first)\b/i.test(
    utterance.trim()
  );
}

function greetingFromMemory(memory: ShopMemory): ChatMessage {
  const last = memory.lookingFor || memory.lastPicks[0]?.name;
  if (!last) return GREETING;
  return {
    id: "welcome",
    role: "assistant",
    reply: `Welcome back. Last time we were on ${last}. Say the same thing, something cheaper, or a new item.`,
    followUps: [
      memory.lookingFor || "Same as last time",
      "Something cheaper",
      "Women’s kurti under 500",
      "Amul milk",
    ].filter((chip, index, all) => all.indexOf(chip) === index),
  };
}

function speakText(text: string) {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text.slice(0, 280));
  utterance.lang = "en-IN";
  utterance.rate = 1.02;
  window.speechSynthesis.speak(utterance);
}

export function ChatShell() {
  const [messages, setMessages] = useState<ChatMessage[]>([GREETING]);
  const [pending, setPending] = useState(false);
  const [previous, setPrevious] = useState<ConstraintSet | undefined>();
  const [lastCandidates, setLastCandidates] = useState<Candidate[]>([]);
  const [lastOrder, setLastOrder] = useState<string | undefined>();
  const [hydrated, setHydrated] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const speakNext = useRef(false);

  // Selection & Comparison state (persists across turns)
  const [selectedProduct, setSelectedProduct] = useState<SelectedProduct | null>(
    null
  );
  const [comparedProductIds, setComparedProductIds] = useState<string[]>([]);

  // Checkout Session State
  const [activeCheckoutSession, setActiveCheckoutSession] = useState<UcpCheckoutSession | null>(null);
  const [isCheckoutLoading, setIsCheckoutLoading] = useState(false);

  // Modal UI state
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [isCompareOpen, setIsCompareOpen] = useState(false);

  useEffect(() => {
    const stored = loadShopMemory();
    if (stored?.messages.length) {
      const restored = stored.messages.filter(
        (message) => message.role !== "loading"
      );
      setMessages(restored.length > 0 ? restored : [greetingFromMemory(stored)]);
      setPrevious(stored.previous);
      setLastOrder(stored.lastOrder);
      const lastShop = [...restored]
        .reverse()
        .find(
          (message) =>
            message.role === "assistant" &&
            message.candidates &&
            message.candidates.length > 0
        );
      if (lastShop && lastShop.role === "assistant" && lastShop.candidates) {
        setLastCandidates(lastShop.candidates);
        rememberProducts(lastShop.candidates.map((c) => c.product));
      }
      nextId = restored.reduce((max, message) => {
        const match = message.id.match(/msg-(\d+)/);
        return match ? Math.max(max, Number(match[1])) : max;
      }, 0);
    } else if (stored?.lookingFor) {
      setMessages([greetingFromMemory(stored)]);
      setPrevious(stored.previous);
      setLastOrder(stored.lastOrder);
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const lastAssistant = [...messages]
      .reverse()
      .find((message) => message.role === "assistant");
    saveShopMemory({
      messages,
      previous,
      lastPicks: picksFromCandidates(lastCandidates),
      lastOrder,
      lookingFor: previous?.searchQuery || previous?.productNoun,
      updatedAt: Date.now(),
    });
    if (
      speakReplies &&
      speakNext.current &&
      lastAssistant &&
      "reply" in lastAssistant &&
      lastAssistant.reply
    ) {
      speakText(lastAssistant.reply);
      speakNext.current = false;
    }
  }, [messages, previous, lastCandidates, lastOrder, hydrated, speakReplies]);

  async function checkoutProduct(product: Product) {
    const loadingId = id();
    setPending(true);
    speakNext.current = speakReplies;
    setMessages((current) => [
      ...current,
      { id: id(), role: "user", text: `I want this: ${product.name}` },
      { id: loadingId, role: "loading" },
    ]);

    try {
      const created = await fetch("/api/ucp/checkout-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          line_items: [{ item: { id: product.id }, quantity: 1 }],
          buyer: {
            email: "shopper@acpmart.in",
            first_name: "Chat",
            last_name: "Shopper",
          },
        }),
      });
      const session = (await created.json()) as UcpCheckoutSession;
      if (session.status === "ready_for_complete" && session.id) {
        await fetch(`/api/ucp/checkout-sessions/${session.id}/complete`, {
          method: "POST",
        });
      }
      const totalPaise = session.totals?.find((entry) => entry.type === "total")
        ?.amount;
      const total =
        typeof totalPaise === "number"
          ? Math.round(totalPaise / 100)
          : product.price;
      const orderId = session.id ?? "placed";
      setLastOrder(`${product.name} (${formatINR(total)}, ${orderId})`);

      setMessages((current) =>
        current.map((message) =>
          message.id === loadingId
            ? {
                id: loadingId,
                role: "assistant",
                reply: `Done — ${product.name} is in your bag for ${formatINR(
                  total
                )}. Pay with UPI or COD on delivery. Order ${orderId}. Want anything else?`,
                followUps: [
                  "Amul milk",
                  "Women’s kurti under 500",
                  "That’s all",
                ],
              }
            : message
        )
      );
    } catch {
      setMessages((current) =>
        current.map((message) =>
          message.id === loadingId
            ? {
                id: loadingId,
                role: "assistant",
                error: "Checkout didn’t go through. Try again in a moment.",
              }
            : message
        )
      );
    } finally {
      setPending(false);
    }
  }

  function startNewChat() {
    window.speechSynthesis?.cancel();
    clearShopMemory();
    setMessages([GREETING]);
    setPrevious(undefined);
    setLastCandidates([]);
    setLastOrder(undefined);
    setSelectedProduct(null);
    setComparedProductIds([]);
    setActiveCheckoutSession(null);
    setIsCheckoutLoading(false);
    nextId = 0;
  }

  async function handleSend(utterance: string) {
    const text = utterance.trim();
    if (!text || pending) return;
    speakNext.current = speakReplies;

    if (/^same as last time\b/i.test(text) && previous?.rawUtterance) {
      const original =
        previous.rawUtterance.split(";")[0]?.trim() || previous.searchQuery;
      if (original) {
        await handleSend(original);
        return;
      }
    }

    if (wantsFirstItem(text) && lastCandidates[0]) {
      await checkoutProduct(lastCandidates[0].product);
      return;
    }

    if (/^(that'?s all|no thanks|i'?m done|done)\b/i.test(text)) {
      setMessages((current) => [
        ...current,
        { id: id(), role: "user", text },
        {
          id: id(),
          role: "assistant",
          reply: "Perfect. I’ll remember this chat next time you open the shop.",
        },
      ]);
      return;
    }

    const loadingId = id();
    setPending(true);
    const history = messages
      .flatMap((message) => {
        if (message.role === "user") return [{ role: "user", text: message.text }];
        if (message.role === "assistant" && message.reply) {
          return [{ role: "assistant", text: message.reply }];
        }
        return [];
      })
      .slice(-20);
    setMessages((current) => [
      ...current,
      { id: id(), role: "user", text },
      { id: loadingId, role: "loading" },
    ]);

    try {
      const stored = loadShopMemory();
      const response = await fetch("/api/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          utterance: text,
          previous,
          history,
          memory: memoryNotes(stored),
        }),
      });
      const data = (await response.json()) as {
        constraints?: ConstraintSet;
        candidates?: Candidate[];
        reply?: string;
        followUps?: string[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || "Could not shop that just now.");
      }

      const candidates = data.candidates ?? [];
      if (candidates.length > 0) {
        rememberProducts(candidates.map((c) => c.product));
      }
      setPrevious(data.constraints);
      setLastCandidates(candidates);
      setMessages((current) =>
        current.map((message) =>
          message.id === loadingId
            ? {
                id: loadingId,
                role: "assistant",
                constraints: data.constraints,
                candidates,
                reply: data.reply,
                followUps: data.followUps,
              }
            : message
        )
      );
    } catch (error) {
      setMessages((current) =>
        current.map((message) =>
          message.id === loadingId
            ? {
                id: loadingId,
                role: "assistant",
                error:
                  error instanceof Error
                    ? error.message
                    : "I lost the shop for a second. Send that again?",
              }
            : message
        )
      );
    } finally {
      setPending(false);
    }
  }

  // Selection Handlers
  function handleChooseProduct(product: Product) {
    setActiveCheckoutSession(null);
    setSelectedProduct({
      productId: product.id,
      product,
      selectedVariants: getDefaultVariants(product),
      quantity: 1,
    });
  }

  function handleDeselectProduct() {
    setSelectedProduct(null);
    setActiveCheckoutSession(null);
  }

  function handleUpdateVariant(type: string, value: string) {
    setSelectedProduct((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        selectedVariants: {
          ...prev.selectedVariants,
          [type]: value,
        },
      };
    });
    setActiveCheckoutSession(null);
  }

  function handleUpdateQuantity(qty: number) {
    setSelectedProduct((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        quantity: qty,
      };
    });
    setActiveCheckoutSession(null);
  }

  // Checkout Session Actions (Phase 8)
  async function handleStartCheckout() {
    if (!selectedProduct) return;
    setIsCheckoutLoading(true);

    try {
      const res = await fetch("/api/ucp/checkout-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          line_items: [
            {
              item: { id: selectedProduct.productId },
              quantity: selectedProduct.quantity,
            },
          ],
          buyer: {
            email: "shopper@acpmart.in",
            first_name: "Chat",
            last_name: "Shopper",
          },
        }),
      });

      if (!res.ok) {
        throw new Error("Failed to create checkout session.");
      }

      const session = (await res.json()) as UcpCheckoutSession;
      setActiveCheckoutSession(session);
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "Error starting checkout session.";
      setMessages((current) => [
        ...current,
        {
          id: id(),
          role: "assistant",
          error: errorMsg,
        },
      ]);
    } finally {
      setIsCheckoutLoading(false);
    }
  }

  async function handleConfirmCheckout() {
    if (!activeCheckoutSession) return;
    setIsCheckoutLoading(true);

    try {
      const res = await fetch(`/api/ucp/checkout-sessions/${activeCheckoutSession.id}/complete`, {
        method: "POST",
      });

      const completedSession = (await res.json()) as UcpCheckoutSession;
      const totalObj = completedSession.totals?.find((t) => t.type === "total");
      const totalAmount = totalObj ? totalObj.amount / 100 : (selectedProduct?.product.price || 0);
      const productName = selectedProduct?.product.name || "Item";
      const orderId = completedSession.id;

      setLastOrder(`${productName} (${formatINR(totalAmount)}, ${orderId})`);

      setMessages((current) => [
        ...current,
        {
          id: id(),
          role: "assistant",
          reply: `🎉 Order Confirmed! ${productName} (Order #${orderId}) for ${formatINR(
            totalAmount
          )}. Payment status: ${completedSession.status}. Pay with UPI or COD on delivery.`,
          followUps: ["Track delivery", "Shop another item", "That's all"],
        },
      ]);

      setActiveCheckoutSession(null);
      setSelectedProduct(null);
    } catch (err: unknown) {
      const errorMsg = err instanceof Error ? err.message : "Failed to complete checkout.";
      setMessages((current) => [
        ...current,
        {
          id: id(),
          role: "assistant",
          error: errorMsg,
        },
      ]);
    } finally {
      setIsCheckoutLoading(false);
    }
  }

  async function handleCancelCheckout() {
    if (!activeCheckoutSession) return;
    try {
      await fetch(`/api/ucp/checkout-sessions/${activeCheckoutSession.id}/cancel`, {
        method: "POST",
      });
    } catch {
      // Ignore cancel network error
    } finally {
      setActiveCheckoutSession(null);
    }
  }

  // Comparison Handlers
  function handleToggleCompare(productId: string) {
    setComparedProductIds((prev) => {
      if (prev.includes(productId)) {
        return prev.filter((id) => id !== productId);
      }
      if (prev.length >= 3) {
        return prev;
      }
      return [...prev, productId];
    });
  }

  function handleClearCompare() {
    setComparedProductIds([]);
  }

  function handleRemoveCompareItem(productId: string) {
    setComparedProductIds((prev) => prev.filter((id) => id !== productId));
  }

  // Collect products for comparison modal
  const allProductsMap = new Map<string, Product>();
  for (const msg of messages) {
    if (msg.role === "assistant" && msg.candidates) {
      for (const c of msg.candidates) {
        allProductsMap.set(c.product.id, c.product);
      }
    }
  }
  if (selectedProduct) {
    allProductsMap.set(selectedProduct.product.id, selectedProduct.product);
  }
  const comparedProducts = comparedProductIds
    .map((id) => allProductsMap.get(id) ?? getProductById(id))
    .filter(Boolean) as Product[];

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <header className="flex items-center justify-between px-4 py-2 border-b mb-2">
        <p className="text-sm font-semibold tracking-tight text-foreground">
          ACP Assistant
        </p>
        <button
          type="button"
          className="rounded-full px-3 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground border"
          onClick={startNewChat}
        >
          New chat
        </button>
      </header>

      <ChatMessageList
        messages={messages}
        onSuggest={handleSend}
        selectedProduct={selectedProduct}
        comparedProductIds={comparedProductIds}
        checkoutSession={activeCheckoutSession}
        isCheckoutLoading={isCheckoutLoading}
        onChooseProduct={handleChooseProduct}
        onDeselectProduct={handleDeselectProduct}
        onUpdateVariant={handleUpdateVariant}
        onUpdateQuantity={handleUpdateQuantity}
        onStartCheckout={handleStartCheckout}
        onConfirmCheckout={handleConfirmCheckout}
        onCancelCheckout={handleCancelCheckout}
        onToggleCompare={handleToggleCompare}
        onClearCompare={handleClearCompare}
        onSeeDetail={(prod) => setDetailProduct(prod)}
        onOpenCompare={() => setIsCompareOpen(true)}
      />

      <div className="mt-4 pb-[env(safe-area-inset-bottom)]">
        <ChatInput
          onSend={handleSend}
          disabled={pending}
          speakReplies={speakReplies}
          onToggleSpeak={() => {
            const next = !speakReplies;
            setSpeakReplies(next);
            if (!next) window.speechSynthesis?.cancel();
          }}
        />
      </div>

      {/* Product Detail Modal */}
      <ProductDetailModal
        product={detailProduct}
        open={Boolean(detailProduct)}
        onOpenChange={(open) => {
          if (!open) setDetailProduct(null);
        }}
        isChosen={selectedProduct?.productId === detailProduct?.id}
        onChoose={handleChooseProduct}
      />

      {/* Product Compare Modal */}
      <ProductCompareModal
        products={comparedProducts}
        open={isCompareOpen}
        onOpenChange={setIsCompareOpen}
        selectedProductId={selectedProduct?.productId}
        onChoose={handleChooseProduct}
        onRemoveCompare={handleRemoveCompareItem}
        onClearAll={handleClearCompare}
      />
    </div>
  );
}
