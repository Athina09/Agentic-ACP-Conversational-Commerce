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
import { rememberProducts, type Product } from "@/lib/catalog";
import { loadClientApiKey, openaiHeaders } from "@/lib/chat/openai-key";
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/ucp/types";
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

function uniqueProducts(products: Product[], limit = 3) {
  const unique: Product[] = [];
  const seen = new Set<string>();
  for (const product of products) {
    if (seen.has(product.id)) continue;
    seen.add(product.id);
    unique.push(product);
    if (unique.length >= limit) break;
  }
  return unique;
}

function withoutPlaceholders(messages: ChatMessage[]) {
  return messages.filter(
    (message) => message.id !== "greet" && message.id !== "welcome" && message.role !== "loading"
  );
}

function wantsFirstItem(utterance: string) {
  return /^(i('?ll)? take the first|the first one|add (the )?first|checkout the first|buy the first)\b/i.test(
    utterance.trim()
  );
}

function wantsSuitPick(utterance: string) {
  return /\b(suits me|the one that suits|your pick|what suits me)\b/i.test(utterance.trim());
}

function wantsCompare(utterance: string) {
  const text = utterance.trim();
  return /^(compare( these)?|pros and cons|show (the )?pros)\b/i.test(text) || /\bcompare (these|them|picks|it)\b/i.test(text);
}

function wantsPayNow(utterance: string) {
  const text = utterance.trim().toLowerCase();
  if (wantsFirstItem(utterance) || wantsSuitPick(utterance)) return true;
  if (/^(buy|purchase|pay|checkout|order)\b/.test(text)) return true;
  if (/\b(buy it|buy this|buy that|get this|get it|pay now|place order|add to (cart|bag))\b/.test(text)) {
    return true;
  }
  if (/\b(gonna|going to|wanna|want to)\s+(buy|get|take|purchase|order)\b/.test(text)) return true;
  return /^i want (it|this|that)\b/.test(text);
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
  const [comparedProducts, setComparedProducts] = useState<Product[]>([]);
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
    handleChooseProduct(product);
    if (!storeRef.current) return;
    commit(
      patchActiveThread(storeRef.current, {
        messages: [
          ...withoutPlaceholders(activeThread(storeRef.current).messages),
          { id: `msg-${Date.now()}-user`, role: "user", text: `I want this: ${product.name}` },
        ],
      })
    );
    await startCheckoutFor(product, 1);
  }

  function handleNewChat() {
    if (!storeRef.current) return;
    window.speechSynthesis?.cancel();
    setSelectedProduct(null);
    setComparedProducts([]);
    setActiveCheckoutSession(null);
    setDetailProduct(null);
    setIsCompareOpen(false);
    commit(startNewThread(storeRef.current));
    setSidebarOpen(false);
  }

  function handlePersonality(id: string) {
    if (!storeRef.current) return;
    setComparedProducts([]);
    setIsCompareOpen(false);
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

    if (wantsPayNow(text)) {
      const shop = lastShopCandidates(thread.messages);
      const product =
        wantsFirstItem(text) && shop[0]
          ? shop[0].product
          : wantsSuitPick(text)
            ? (shop.find((candidate) => candidate.suitsYou) ?? shop[0])?.product
            : selectedProduct?.product ||
              (shop.find((candidate) => candidate.suitsYou) ?? shop[0])?.product;
      if (product) {
        await checkoutProduct(product);
        return;
      }
    }

    if (wantsCompare(text)) {
      const shop = lastShopCandidates(thread.messages);
      const unique = uniqueProducts(shop.map((candidate) => candidate.product));
      if (unique.length > 0) {
        setComparedProducts(unique);
        setIsCompareOpen(true);
        commit(
          patchActiveThread(snapshot, {
            messages: [
              ...withoutPlaceholders(thread.messages),
              { id: `msg-${Date.now()}-user`, role: "user", text },
              {
                id: `msg-${Date.now()}-bot`,
                role: "assistant",
                reply:
                  unique.length === 1
                    ? `I’ve added ${unique[0].name} to compare. Tap Compare on another card to put them side by side.`
                    : `Here’s a side-by-side of these ${unique.length} picks. Tap Compare on a card to add or remove one.`,
                followUps: ["I'll take the one that suits me", "Something better", "That’s all"],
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

  async function startCheckoutFor(product: Product, quantity = 1) {
    setIsCheckoutLoading(true);
    try {
      const res = await fetch("/api/ucp/checkout-sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          line_items: [
            {
              item: { id: product.id },
              quantity,
            },
          ],
          buyer: { email: "shopper@acpmart.in", first_name: "Chat", last_name: "Shopper" },
          products: [product],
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

  async function handleStartCheckout() {
    if (!selectedProduct) return;
    await startCheckoutFor(selectedProduct.product, selectedProduct.quantity);
  }

  async function handleConfirmCheckout(payment?: RazorpayPaymentProof) {
    if (!activeCheckoutSession) return;
    setIsCheckoutLoading(true);
    try {
      const res = await fetch(`/api/ucp/checkout-sessions/${activeCheckoutSession.id}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payment ?? {}),
      });
      const completedSession = (await res.json()) as UcpCheckoutSession;
      if (!res.ok) {
        const fail = completedSession.messages?.find((message) => message.type === "error");
        throw new Error(fail?.content || "Failed to complete checkout.");
      }
      const totalObj = completedSession.totals?.find((t) => t.type === "total");
      const totalAmount = totalObj ? totalObj.amount / 100 : selectedProduct?.product.price || 0;
      const productName = selectedProduct?.product.name || "Item";
      const orderId = completedSession.id;
      const paymentId =
        payment?.razorpay_payment_id ||
        (completedSession.payment?.instruments?.[0] as { payment_id?: string } | undefined)?.payment_id;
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
                reply: paymentId
                  ? `Paid — ${productName} (Order #${orderId}, payment ${paymentId}) for ${formatINR(
                      totalAmount
                    )}.`
                  : `Order confirmed — ${productName} (Order #${orderId}) for ${formatINR(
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

  function handleToggleCompare(product: Product) {
    const exists = comparedProducts.some((item) => item.id === product.id);
    if (exists) {
      setComparedProducts((prev) => prev.filter((item) => item.id !== product.id));
      return;
    }
    if (comparedProducts.length >= 3) {
      setIsCompareOpen(true);
      return;
    }
    const next = [...comparedProducts, product];
    setComparedProducts(next);
    if (next.length >= 2) setIsCompareOpen(true);
  }

  function handleClearCompare() {
    setComparedProducts([]);
    setIsCompareOpen(false);
  }

  function handleRemoveCompareItem(productId: string) {
    setComparedProducts((prev) => prev.filter((item) => item.id !== productId));
  }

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
          setComparedProducts([]);
          setIsCompareOpen(false);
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
          onChoose={checkoutProduct}
          personality={persona}
          onPersonality={handlePersonality}
          facts={rememberedFacts(store)}
          depth={historyDepth(store)}
          selectedProduct={selectedProduct}
          comparedProductIds={comparedProducts.map((product) => product.id)}
          checkoutSession={activeCheckoutSession}
          isCheckoutLoading={isCheckoutLoading}
          onChooseProduct={checkoutProduct}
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
        onChoose={checkoutProduct}
      />
      {isCompareOpen ? (
        <ProductCompareModal
          products={comparedProducts}
          open
          onOpenChange={setIsCompareOpen}
          selectedProductId={selectedProduct?.productId}
          onChoose={checkoutProduct}
          onRemoveCompare={handleRemoveCompareItem}
          onClearAll={handleClearCompare}
        />
      ) : null}
    </div>
  );
}
