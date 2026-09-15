"use client";

import { useEffect, useState } from "react";
import { PanelLeft, PanelLeftClose, Terminal } from "lucide-react";
import { ChatInput } from "@/components/chat/ChatInput";
import { ChatMessageList } from "@/components/chat/ChatMessageList";
import { ChatSidebar } from "@/components/chat/ChatSidebar";
import { SettingsDialog } from "@/components/chat/SettingsDialog";
import { ShoppingProfileDialog } from "@/components/chat/ShoppingProfileDialog";
import { ProtocolTracePanel, type TraceLayout } from "@/components/protocol/ProtocolTracePanel";
import { ProductCompareModal } from "@/components/product/ProductCompareModal";
import { ProductDetailModal } from "@/components/product/ProductDetailModal";
import { useChatController } from "@/hooks/chat/use-chat-controller";
import { useCheckout } from "@/hooks/checkout/use-checkout";
import { useProductCompare } from "@/hooks/product/use-product-compare";
import { useProductSelection } from "@/hooks/product/use-product-selection";
import { useProtocolTrace } from "@/hooks/protocol/use-protocol-trace";
import { useServerLlmKey } from "@/hooks/chat/use-server-llm-key";
import { useShopStore } from "@/hooks/chat/use-shop-store";
import { useSpeech } from "@/hooks/chat/use-speech";
import { lastShopCandidates } from "@/lib/domain/chat/thread-messages";
import { activeThread } from "@/lib/infrastructure/persistence/shop-store";

export function ChatShell() {
  const shop = useShopStore();
  const speech = useSpeech();
  const selection = useProductSelection();
  const compare = useProductCompare();
  const checkout = useCheckout(shop);
  const chat = useChatController({ shop, speech, selection, compare, checkout });
  const hasServerKey = useServerLlmKey();
  const trace = useProtocolTrace();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // Desktop-only: the sidebar used to be permanently docked there with no way to
  // hide it (only the mobile drawer had a close control). Persisted so the choice
  // survives a reload instead of resetting every time.
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  useEffect(() => {
    const stored = window.localStorage.getItem("chat-sidebar-collapsed");
    if (stored === "true") setSidebarCollapsed(true);
  }, []);
  function toggleSidebarCollapsed() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem("chat-sidebar-collapsed", String(next));
      return next;
    });
  }
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [traceLayout, setTraceLayout] = useState<TraceLayout>("normal");

  const currentThread = shop.store ? activeThread(shop.store) : null;
  const activeConstraintVal = currentThread?.previous?.maxPrice ?? shop.store?.profile?.lastConstraints?.maxPrice;
  const activeBudgetConstraint = activeConstraintVal
    ? { type: "budget_max" as const, value: activeConstraintVal, currency: "INR", statedAt: Date.now() }
    : undefined;

  function resetThreadUi() {
    speech.stop();
    selection.reset();
    compare.reset();
    checkout.clear();
  }

  return (
    <div className="flex h-full min-h-0 flex-1">
      <ChatSidebar
        store={shop.store}
        open={sidebarOpen}
        collapsed={sidebarCollapsed}
        onClose={() => setSidebarOpen(false)}
        onNewChat={() => {
          resetThreadUi();
          shop.newThread();
          setSidebarOpen(false);
        }}
        onSelect={(id) => {
          resetThreadUi();
          shop.select(id);
          setSidebarOpen(false);
        }}
        onDelete={(id) => shop.remove(id)}
        onSettings={() => setSettingsOpen(true)}
        onProfile={() => setProfileOpen(true)}
      />
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-white">
        <header className="flex h-12 shrink-0 items-center justify-between px-2 md:px-3">
          <div className="flex min-w-0 items-center gap-1">
            <button
              type="button"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground/70 hover:bg-muted md:hidden"
              aria-label="Open chats"
              onClick={() => setSidebarOpen(true)}
            >
              <PanelLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              className="hidden h-9 w-9 items-center justify-center rounded-lg text-foreground/70 hover:bg-muted md:flex"
              aria-label={sidebarCollapsed ? "Show chat history" : "Hide chat history"}
              aria-pressed={sidebarCollapsed}
              title={sidebarCollapsed ? "Show chat history" : "Hide chat history"}
              onClick={toggleSidebarCollapsed}
            >
              {sidebarCollapsed ? <PanelLeft className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
            </button>
            <p className="truncate rounded-lg px-2 py-1 text-sm font-medium text-foreground">
              {shop.persona.name}
            </p>
          </div>
          <button
            type="button"
            className={`flex h-9 items-center gap-1.5 rounded-lg px-2 text-xs ${
              trace.open
                ? "bg-foreground text-background"
                : "text-foreground/70 hover:bg-muted"
            }`}
            aria-pressed={trace.open}
            aria-label="Toggle protocol trace"
            onClick={() => {
              trace.setOpen((open) => {
                if (open) setTraceLayout("normal");
                return !open;
              });
            }}
          >
            <Terminal className="h-4 w-4" />
            <span className="hidden sm:inline">Trace</span>
          </button>
        </header>
        <ChatMessageList
          messages={shop.messages}
          onSuggest={chat.handleSend}
          personality={shop.persona}
          onPersonality={(id) => {
            compare.reset();
            shop.newThread(id);
          }}
          commerce={{
            selectedProduct: selection.selectedProduct,
            comparedProductIds: compare.comparedIds,
            checkoutSession: checkout.session,
            isCheckoutLoading: checkout.loading,
            paymentRequested: checkout.paymentRequested,
            onPaymentPromptHandled: checkout.clearPaymentRequest,
            onChooseProduct: chat.pickProduct,
            onDeselectProduct: () => {
              selection.deselect();
              checkout.clear();
            },
            onUpdateVariant: (type, value) => {
              selection.updateVariant(type, value);
              checkout.clear();
            },
            onUpdateQuantity: (qty) => {
              selection.updateQuantity(qty);
              checkout.clear();
            },
            onStartCheckout: () => {
              void chat.beginCheckout(activeBudgetConstraint);
            },
            onConfirmCheckout: async (payment) => {
              const ok = await checkout.confirm(selection.selectedProduct, payment);
              chat.markPayment(ok);
              if (ok) selection.deselect();
            },
            onCancelCheckout: () => {
              void checkout.cancel().then((canceled) => {
                if (canceled) chat.markCancelled();
              });
            },
            onUpdateCheckoutSession: (sess) => checkout.setSession(sess),
            onToggleCompare: compare.toggle,
            onSeeDetail: (product) => selection.setDetailProduct(product),
            onStartBundleCheckout: (products) => {
              void checkout.startBundleFor(
                products.map((product) => ({ product, quantity: 1 })),
                activeBudgetConstraint
              );
            },
          }}

          onClearCompare={compare.clear}
          onOpenCompare={() => compare.setIsCompareOpen(true)}
        />
        <ChatInput
          onSend={chat.handleSend}
          disabled={chat.pending}
          placeholder="Ask anything"
          speakReplies={speech.speakReplies}
          onToggleSpeak={speech.toggle}
        />
      </div>
      {trace.open ? (
        <>
          {traceLayout === "expanded" || traceLayout === "minimized" ? null : (
            <button
              type="button"
              className="fixed inset-0 z-30 bg-black/30 xl:hidden"
              aria-label="Close protocol trace"
              onClick={() => {
                setTraceLayout("normal");
                trace.setOpen(false);
              }}
            />
          )}
          <div
            className={
              traceLayout === "minimized"
                ? "fixed bottom-4 right-4 z-40 h-auto w-[min(calc(100vw-2rem),280px)] overflow-hidden rounded-lg border border-zinc-800 shadow-xl"
                : traceLayout === "expanded"
                  ? "fixed inset-3 z-40 overflow-hidden rounded-lg border border-zinc-800 shadow-2xl xl:static xl:inset-auto xl:z-0 xl:w-[min(56vw,760px)] xl:shrink-0 xl:rounded-none xl:border-0 xl:shadow-none"
                  : "fixed inset-y-0 right-0 z-40 w-[min(100vw,420px)] xl:static xl:z-0 xl:w-[400px] xl:shrink-0"
            }
          >
            <ProtocolTracePanel
              events={trace.events}
              layout={traceLayout}
              onLayoutChange={setTraceLayout}
              onClose={() => {
                setTraceLayout("normal");
                trace.setOpen(false);
              }}
              onClear={trace.clear}
            />
          </div>
        </>
      ) : null}
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} hasServerKey={hasServerKey} />
      <ShoppingProfileDialog
        open={profileOpen}
        onOpenChange={setProfileOpen}
        profile={shop.store.profile}
        onForget={() => shop.forgetPreferences()}
      />
      <ProductDetailModal
        product={selection.detailProduct}
        open={Boolean(selection.detailProduct)}
        onOpenChange={(open) => {
          if (!open) selection.setDetailProduct(null);
        }}
        isChosen={selection.selectedProduct?.productId === selection.detailProduct?.id}
        onChoose={chat.pickProduct}
        relatedProducts={
          shop.store
            ? lastShopCandidates(activeThread(shop.store).messages).map((row) => row.product)
            : []
        }
        onSelectRelated={(product) => selection.setDetailProduct(product)}
      />
      {compare.isCompareOpen ? (
        <ProductCompareModal
          products={compare.comparedProducts}
          open
          onOpenChange={compare.setIsCompareOpen}
          selectedProductId={selection.selectedProduct?.productId}
          onChoose={chat.pickProduct}
          onRemoveCompare={compare.remove}
          onClearAll={compare.clear}
        />
      ) : null}
    </div>
  );
}
