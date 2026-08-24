"use client";

import { useEffect, useRef, useState } from "react";
import { PanelLeft } from "lucide-react";
import { ChatInput } from "@/components/chat/ChatInput";
import { ChatMessageList } from "@/components/chat/ChatMessageList";
import { ChatSidebar } from "@/components/chat/ChatSidebar";
import { SettingsDialog } from "@/components/chat/SettingsDialog";
import type { ChatMessage } from "@/components/chat/types";
import { ProductCompareModal } from "@/components/product/ProductCompareModal";
import { ProductDetailModal } from "@/components/product/ProductDetailModal";
import type { SelectedProduct } from "@/components/product/types";
import type { Candidate } from "@/lib/agent/candidates";
import type { ConstraintSet } from "@/lib/agent/intent-parser";
import { getProductById, rememberProducts, type Product } from "@/lib/catalog";
import { loadClientApiKey, openaiHeaders } from "@/lib/chat/openai-key";
import type { UcpCheckoutSession } from "@/lib/ucp/types";
import { greetingFor, personalityById } from "@/lib/chat/personalities";
import {
  EMPTY_GREETING,
  activeThread,
  deleteThread,
  followUpConstraints,
  hasProfileHistory,
  historyDepth,
  historyWindow,
  loadShopStore,
  memoryNotes,
  patchActiveThread,
  picksFromCandidates,
  rememberedFacts,
  saveShopStore,
  selectThread,
  startNewThread,
  type ShopStore,
} from "@/lib/chat/shop-memory";
import { formatINR } from "@/lib/india";

function greetingFromStore(store: ShopStore): ChatMessage {
  const persona = personalityById(activeThread(store)?.personalityId || store.lastPersonalityId);
  const greet = greetingFor(persona.id);
  const facts = rememberedFacts(store);
  const depth = historyDepth(store);
  if (facts.length === 0 && !store.profile.lookingFor) return greet;
  if (persona.id === "chatgpt") return greet;
  if (persona.id === "ava") {
    const preview = facts.slice(0, depth === "deep" ? 4 : 2).join(" · ");
    return {
      ...greet,
      id: "welcome",
      reply: preview
        ? `How can I help you today?\n\nI still have ${preview}. Ask me what to buy this week and I’ll rank from the whole history.`
        : greet.reply,
      followUps: persona.starters,
    };
  }
  const last = store.profile.lookingFor || store.profile.lastPicks[0]?.name;
  if (!last) return greet;
  return {
    ...greet,
    id: "welcome",
    reply: `Welcome back — I’m ${persona.name}. Last time we were on ${last}. Continue, or pick another personality.`,
    followUps: [last, ...persona.starters].filter((chip, index, all) => all.indexOf(chip) === index).slice(0, 4),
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

function lastShopCandidates(messages: ChatMessage[]) {
  const lastShop = [...messages].reverse().find(
    (message) => message.role === "assistant" && message.candidates && message.candidates.length > 0
  );
  return lastShop && lastShop.role === "assistant" ? lastShop.candidates ?? [] : [];
}

function withoutPlaceholders(messages: ChatMessage[]) {
  return messages.filter(
    (message) => message.id !== "greet" && message.id !== "welcome" && message.role !== "loading"
  );
}

function wantsFirstItem(utterance: string) {
  return /^(i('?ll)? take the first|the first one|add (the )?first|checkout the first)\b/i.test(
    utterance.trim()
  );
}

function wantsSuitPick(utterance: string) {
  return /\b(suits me|the one that suits|your pick|what suits me)\b/i.test(utterance.trim());
}

function getDefaultVariants(product: Product): Record<string, string> {
  const initial: Record<string, string> = {};
  if (product.variants && product.variants.length > 0) {
    for (const variant of product.variants) {
      if (variant.options && variant.options.length > 0) {
        initial[variant.type] = variant.options[0];
      }
    }
  }
  return initial;
}

export function ChatShell() {
  const [store, setStore] = useState<ShopStore | null>(null);
  const [pending, setPending] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [hasServerKey, setHasServerKey] = useState(false);
  const [hasClientKey, setHasClientKey] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<SelectedProduct | null>(null);
  const [comparedProductIds, setComparedProductIds] = useState<string[]>([]);
  const [activeCheckoutSession, setActiveCheckoutSession] = useState<UcpCheckoutSession | null>(
    null
  );
  const [isCheckoutLoading, setIsCheckoutLoading] = useState(false);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [isCompareOpen, setIsCompareOpen] = useState(false);
  const speakNext = useRef(false);
  const storeRef = useRef<ShopStore | null>(null);

  useEffect(() => {
    fetch("/api/chat")
      .then((response) => response.json())
      .then((data: { hasServerKey?: boolean }) => setHasServerKey(Boolean(data.hasServerKey)))
      .catch(() => setHasServerKey(false));
  }, []);

  useEffect(() => {
    setHasClientKey(Boolean(loadClientApiKey()));
  }, [settingsOpen]);

  useEffect(() => {
    const loaded = loadShopStore();
    const current = activeThread(loaded);
    const empty = !current.messages.some((message) => message.role === "user");
    const next =
      empty && hasProfileHistory(loaded)
        ? patchActiveThread(loaded, { messages: [greetingFromStore(loaded)] })
        : loaded;
    storeRef.current = next;
    setStore(next);
  }, []);

  useEffect(() => {
    if (!store) return;
    storeRef.current = store;
    saveShopStore(store);
  }, [store]);

  function commit(next: ShopStore) {
    storeRef.current = next;
    setStore(next);
    saveShopStore(next);
    return next;
  }

  const active = store ? activeThread(store) : null;
  const messages = active?.messages ?? [EMPTY_GREETING];
  const persona = personalityById(active?.personalityId || store?.lastPersonalityId);
  const grokLive = hasServerKey || hasClientKey;

  async function checkoutProduct(product: Product) {
    if (!storeRef.current) return;
    const loadingId = `msg-${Date.now()}-load`;
    const userId = `msg-${Date.now()}-user`;
    speakNext.current = speakReplies;
    setPending(true);
    commit(
      patchActiveThread(storeRef.current, {
        messages: [
          ...withoutPlaceholders(activeThread(storeRef.current).messages),
          { id: userId, role: "user", text: `I want this: ${product.name}` },
          { id: loadingId, role: "loading" },
        ],
      })
    );

    try {
      const created = await fetch("/api/ucp/checkout-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          line_items: [{ item: { id: product.id }, quantity: 1 }],
          buyer: { email: "shopper@acpmart.in", first_name: "Chat", last_name: "Shopper" },
        }),
      });
      const session = (await created.json()) as {
        id?: string;
        status?: string;
        totals?: { type: string; amount: number }[];
      };
      if (session.status === "ready_for_complete" && session.id) {
        await fetch(`/api/ucp/checkout-sessions/${session.id}/complete`, { method: "POST" });
      }
      const totalPaise = session.totals?.find((entry) => entry.type === "total")?.amount;
      const total = typeof totalPaise === "number" ? Math.round(totalPaise / 100) : product.price;
      const orderId = session.id ?? "placed";
      const lastOrder = `${product.name} (${formatINR(total)}, ${orderId})`;
      const reply = `Done — ${product.name} is in your bag for ${formatINR(total)}. Pay with UPI or COD on delivery. Order ${orderId}. Want anything else?`;
      const current = storeRef.current;
      if (!current) return;
      commit(
        patchActiveThread(current, {
          lastOrder,
          messages: activeThread(current).messages.map((message) =>
            message.id === loadingId
              ? {
                  id: loadingId,
                  role: "assistant",
                  reply,
                  followUps: ["Amul milk", "Women’s kurti under 500", "That’s all"],
                }
              : message
          ),
        })
      );
      if (speakReplies && speakNext.current) {
        speakText(reply);
        speakNext.current = false;
      }
    } catch {
      const current = storeRef.current;
      if (!current) return;
      commit(
        patchActiveThread(current, {
          messages: activeThread(current).messages.map((message) =>
            message.id === loadingId
              ? {
                  id: loadingId,
                  role: "assistant",
                  error: "Checkout didn’t go through. Try again in a moment.",
                }
              : message
          ),
        })
      );
    } finally {
      setPending(false);
    }
  }

  function handleNewChat() {
    if (!storeRef.current) return;
    window.speechSynthesis?.cancel();
    setSelectedProduct(null);
    setComparedProductIds([]);
    setActiveCheckoutSession(null);
    setDetailProduct(null);
    setIsCompareOpen(false);
    commit(startNewThread(storeRef.current));
    setSidebarOpen(false);
  }

  function handlePersonality(id: string) {
    if (!storeRef.current) return;
    commit(startNewThread(storeRef.current, id));
  }

  async function handleSend(utterance: string) {
    const text = utterance.trim();
    if (!text || pending || !storeRef.current) return;
    speakNext.current = speakReplies;
    const snapshot = storeRef.current;
    const thread = activeThread(snapshot);
    const previous = followUpConstraints(snapshot, text);

    if (/^same as last time\b/i.test(text)) {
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

    if (wantsFirstItem(text) && lastShopCandidates(thread.messages)[0]) {
      await checkoutProduct(lastShopCandidates(thread.messages)[0].product);
      return;
    }

    if (wantsSuitPick(text)) {
      const shop = lastShopCandidates(thread.messages);
      const hero = shop.find((candidate) => candidate.suitsYou) ?? shop[0];
      if (hero) {
        await checkoutProduct(hero.product);
        return;
      }
    }

    if (/^(compare( these)?|pros and cons|show (the )?pros)\b/i.test(text)) {
      const shop = lastShopCandidates(thread.messages);
      if (shop.length > 1) {
        commit(
          patchActiveThread(snapshot, {
            messages: [
              ...withoutPlaceholders(thread.messages),
              { id: `msg-${Date.now()}-user`, role: "user", text },
              {
                id: `msg-${Date.now()}-bot`,
                role: "assistant",
                candidates: shop,
                reply: `Here’s how they stack up. The left one is what actually suits you.`,
                followUps: ["I'll take the one that suits me", "Something better", "That’s all"],
                compareView: true,
              },
            ],
          })
        );
        return;
      }
    }

    if (/^(that'?s all|no thanks|i'?m done|done)\b/i.test(text)) {
      commit(
        patchActiveThread(snapshot, {
          messages: [
            ...withoutPlaceholders(thread.messages),
            { id: `msg-${Date.now()}-user`, role: "user", text },
            {
              id: `msg-${Date.now()}-bot`,
              role: "assistant",
              reply: "Perfect. I’ll keep this chat in the sidebar — open it anytime.",
            },
          ],
        })
      );
      return;
    }

    const loadingId = `msg-${Date.now()}-load`;
    setPending(true);
    const history = withoutPlaceholders(thread.messages)
      .flatMap((message) => {
        if (message.role === "user") return [{ role: "user", text: message.text }];
        if (message.role === "assistant" && message.reply) {
          return [{ role: "assistant", text: message.reply }];
        }
        return [];
      })
      .slice(-historyWindow(snapshot));
    commit(
      patchActiveThread(snapshot, {
        messages: [
          ...withoutPlaceholders(thread.messages),
          { id: `msg-${Date.now()}-user`, role: "user", text },
          { id: loadingId, role: "loading" },
        ],
      })
    );

    try {
      const live = storeRef.current;
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: openaiHeaders(),
        body: JSON.stringify({
          utterance: text,
          personalityId: thread.personalityId || "chatgpt",
          previous,
          history,
          memory: memoryNotes(live),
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
        rememberProducts(candidates.map((candidate) => candidate.product));
      }
      const current = storeRef.current;
      if (!current) return;
      commit(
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
                  role: "assistant",
                  constraints: data.constraints,
                  candidates,
                  reply: data.reply,
                  followUps: data.followUps,
                  compareView: /\b(compare|better|pros|cons)\b/i.test(text),
                }
              : message
          ),
        })
      );
      const lastAssistant = data.reply;
      if (speakReplies && speakNext.current && lastAssistant) {
        speakText(lastAssistant);
        speakNext.current = false;
      }
    } catch (error) {
      const current = storeRef.current;
      if (!current) return;
      commit(
        patchActiveThread(current, {
          messages: activeThread(current).messages.map((message) =>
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
          ),
        })
      );
    } finally {
      setPending(false);
    }
  }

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

  function pushAssistant(patch: { reply?: string; error?: string; followUps?: string[] }) {
    if (!storeRef.current) return;
    const id = `msg-${Date.now()}-bot`;
    commit(
      patchActiveThread(storeRef.current, {
        messages: [
          ...withoutPlaceholders(activeThread(storeRef.current).messages),
          { id, role: "assistant", ...patch },
        ],
      })
    );
  }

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
          buyer: { email: "shopper@acpmart.in", first_name: "Chat", last_name: "Shopper" },
        }),
      });
      if (!res.ok) {
        throw new Error("Failed to create checkout session.");
      }
      const session = (await res.json()) as UcpCheckoutSession;
      setActiveCheckoutSession(session);
    } catch (err: unknown) {
      pushAssistant({
        error: err instanceof Error ? err.message : "Error starting checkout session.",
      });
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
      const totalAmount = totalObj ? totalObj.amount / 100 : selectedProduct?.product.price || 0;
      const productName = selectedProduct?.product.name || "Item";
      const orderId = completedSession.id;
      const lastOrder = `${productName} (${formatINR(totalAmount)}, ${orderId})`;
      if (storeRef.current) {
        commit(
          patchActiveThread(storeRef.current, {
            lastOrder,
            messages: [
              ...withoutPlaceholders(activeThread(storeRef.current).messages),
              {
                id: `msg-${Date.now()}-bot`,
                role: "assistant",
                reply: `Order confirmed — ${productName} (Order #${orderId}) for ${formatINR(
                  totalAmount
                )}. Pay with UPI or COD on delivery.`,
                followUps: ["Track delivery", "Shop another item", "That's all"],
              },
            ],
          })
        );
      }
      setActiveCheckoutSession(null);
      setSelectedProduct(null);
    } catch (err: unknown) {
      pushAssistant({
        error: err instanceof Error ? err.message : "Failed to complete checkout.",
      });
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

  function handleToggleCompare(productId: string) {
    setComparedProductIds((prev) => {
      if (prev.includes(productId)) {
        return prev.filter((id) => id !== productId);
      }
      if (prev.length >= 3) return prev;
      return [...prev, productId];
    });
  }

  function handleClearCompare() {
    setComparedProductIds([]);
  }

  function handleRemoveCompareItem(productId: string) {
    setComparedProductIds((prev) => prev.filter((id) => id !== productId));
  }

  const allProductsMap = new Map<string, Product>();
  for (const msg of messages) {
    if (msg.role === "assistant" && msg.candidates) {
      for (const candidate of msg.candidates) {
        allProductsMap.set(candidate.product.id, candidate.product);
      }
    }
  }
  if (selectedProduct) {
    allProductsMap.set(selectedProduct.product.id, selectedProduct.product);
  }
  const comparedProducts = comparedProductIds
    .map((id) => allProductsMap.get(id) ?? getProductById(id))
    .filter(Boolean) as Product[];

  if (!store || !active) {
    return <div className="flex h-full flex-1 bg-background" />;
  }

  return (
    <div className="flex h-full min-h-0 flex-1">
      <ChatSidebar
        store={store}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onNewChat={handleNewChat}
        onSelect={(id) => {
          commit(selectThread(storeRef.current ?? store, id));
          setSidebarOpen(false);
        }}
        onDelete={(id) => commit(deleteThread(storeRef.current ?? store, id))}
        onSettings={() => setSettingsOpen(true)}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between px-3 py-3 md:px-4">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted md:hidden"
              aria-label="Open chats"
              onClick={() => setSidebarOpen(true)}
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <p className="truncate text-sm font-medium tracking-tight">
              {persona.name}
              {active.title !== "New chat" ? ` · ${active.title}` : ""}
              {persona.id === "chatgpt" && !grokLive ? " · not live" : ""}
            </p>
          </div>
          <button
            type="button"
            className="hidden rounded-full px-3 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground md:inline"
            onClick={handleNewChat}
          >
            New chat
          </button>
        </header>
        <ChatMessageList
          messages={messages}
          onSuggest={handleSend}
          onChoose={handleChooseProduct}
          personality={persona}
          onPersonality={handlePersonality}
          facts={rememberedFacts(store)}
          depth={historyDepth(store)}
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
        <ChatInput
          onSend={handleSend}
          disabled={pending}
          placeholder={
            persona.id === "chatgpt" && !grokLive
              ? "Message Grok — add Gemini key for live chat"
              : persona.placeholder
          }
          speakReplies={speakReplies}
          onToggleSpeak={() => {
            const next = !speakReplies;
            setSpeakReplies(next);
            if (!next) window.speechSynthesis?.cancel();
          }}
        />
      </div>
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} hasServerKey={hasServerKey} />
      <ProductDetailModal
        product={detailProduct}
        open={Boolean(detailProduct)}
        onOpenChange={(open) => {
          if (!open) setDetailProduct(null);
        }}
        isChosen={selectedProduct?.productId === detailProduct?.id}
        onChoose={handleChooseProduct}
      />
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
