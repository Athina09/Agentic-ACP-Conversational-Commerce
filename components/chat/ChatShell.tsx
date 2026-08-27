"use client";

import { useState } from "react";
import { PanelLeft } from "lucide-react";
import { ChatInput } from "@/components/chat/ChatInput";
import { ChatMessageList } from "@/components/chat/ChatMessageList";
import { ChatSidebar } from "@/components/chat/ChatSidebar";
import { SettingsDialog } from "@/components/chat/SettingsDialog";
import { ProductCompareModal } from "@/components/product/ProductCompareModal";
import { ProductDetailModal } from "@/components/product/ProductDetailModal";
import { useChatController } from "@/hooks/chat/use-chat-controller";
import { useCheckout } from "@/hooks/checkout/use-checkout";
import { useProductCompare } from "@/hooks/product/use-product-compare";
import { useProductSelection } from "@/hooks/product/use-product-selection";
import { useServerLlmKey } from "@/hooks/chat/use-server-llm-key";
import { useShopStore } from "@/hooks/chat/use-shop-store";
import { useSpeech } from "@/hooks/chat/use-speech";

import { activeThread } from "@/lib/infrastructure/persistence/shop-store";

export function ChatShell() {
  const shop = useShopStore();
  const speech = useSpeech();
  const selection = useProductSelection();
  const compare = useProductCompare();
  const checkout = useCheckout(shop);
  const chat = useChatController({ shop, speech, selection, compare, checkout });
  const hasServerKey = useServerLlmKey();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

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

  if (!shop.store || !shop.active) {
    return (
      <div className="flex h-full min-h-0 flex-1 bg-white">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="flex h-12 shrink-0 items-center px-3">
            <p className="text-sm font-medium text-foreground">ACP</p>
          </header>
          <div className="flex-1" />
          <div className="border-t px-3 py-3 text-sm text-muted-foreground">Ask anything</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1">
      <ChatSidebar
        store={shop.store}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onNewChat={() => {
          resetThreadUi();
          shop.newThread();
          setSidebarOpen(false);
        }}
        onSelect={(id) => {
          shop.select(id);
          compare.reset();
          setSidebarOpen(false);
        }}
        onDelete={(id) => shop.remove(id)}
        onSettings={() => setSettingsOpen(true)}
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
            <p className="truncate rounded-lg px-2 py-1 text-sm font-medium text-foreground">
              {shop.persona.name}
            </p>
          </div>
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
              if (!selection.selectedProduct) return;
              void checkout.startFor(
                selection.selectedProduct.product,
                selection.selectedProduct.quantity,
                activeBudgetConstraint
              );
            },
            onConfirmCheckout: async (payment) => {
              const ok = await checkout.confirm(selection.selectedProduct, payment);
              if (ok) selection.deselect();
            },
            onCancelCheckout: () => void checkout.cancel(),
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
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} hasServerKey={hasServerKey} />
      <ProductDetailModal
        product={selection.detailProduct}
        open={Boolean(selection.detailProduct)}
        onOpenChange={(open) => {
          if (!open) selection.setDetailProduct(null);
        }}
        isChosen={selection.selectedProduct?.productId === selection.detailProduct?.id}
        onChoose={chat.pickProduct}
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
