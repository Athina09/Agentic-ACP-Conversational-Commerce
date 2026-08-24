"use client";

import { useState } from "react";
import { ChatInput } from "@/components/chat/ChatInput";
import { ChatMessageList } from "@/components/chat/ChatMessageList";
import type { ChatMessage } from "@/components/chat/types";
import { ProductCompareModal } from "@/components/product/ProductCompareModal";
import { ProductDetailModal } from "@/components/product/ProductDetailModal";
import type { SelectedProduct } from "@/components/product/types";
import type { Candidate } from "@/lib/agent/candidates";
import type { ConstraintSet } from "@/lib/agent/intent-parser";
import { getProductById, rememberProducts, type Product } from "@/lib/catalog";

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

export function ChatShell() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState(false);

  // Selection & Comparison state (persists across turns)
  const [selectedProduct, setSelectedProduct] = useState<SelectedProduct | null>(
    null
  );
  const [comparedProductIds, setComparedProductIds] = useState<string[]>([]);

  // Modal UI state
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [isCompareOpen, setIsCompareOpen] = useState(false);

  async function handleSend(utterance: string) {
    const loadingId = id();
    setPending(true);
    setMessages((current) => [
      ...current,
      { id: id(), role: "user", text: utterance },
      { id: loadingId, role: "loading" },
    ]);

    try {
      const response = await fetch("/api/discover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ utterance }),
      });
      const data = (await response.json()) as {
        constraints?: ConstraintSet;
        candidates?: Candidate[];
        error?: string;
      };

      if (!response.ok) {
        throw new Error(data.error || "Discover request failed.");
      }

      if (data.candidates && data.candidates.length > 0) {
        rememberProducts(data.candidates.map((c) => c.product));
      }

      setMessages((current) =>
        current.map((message) =>
          message.id === loadingId
            ? {
                id: loadingId,
                role: "assistant",
                constraints: data.constraints,
                candidates: data.candidates ?? [],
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
                    : "Could not reach the discovery API.",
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
    setSelectedProduct({
      productId: product.id,
      product,
      selectedVariants: getDefaultVariants(product),
      quantity: 1,
    });
  }

  function handleDeselectProduct() {
    setSelectedProduct(null);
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
  }

  function handleUpdateQuantity(qty: number) {
    setSelectedProduct((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        quantity: qty,
      };
    });
  }

  // Comparison Handlers
  function handleToggleCompare(productId: string) {
    setComparedProductIds((prev) => {
      if (prev.includes(productId)) {
        return prev.filter((id) => id !== productId);
      }
      if (prev.length >= 3) {
        // Limit max 3 items for comparison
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
    <>
      <ChatMessageList
        messages={messages}
        onSuggest={handleSend}
        selectedProduct={selectedProduct}
        comparedProductIds={comparedProductIds}
        onChooseProduct={handleChooseProduct}
        onDeselectProduct={handleDeselectProduct}
        onUpdateVariant={handleUpdateVariant}
        onUpdateQuantity={handleUpdateQuantity}
        onToggleCompare={handleToggleCompare}
        onClearCompare={handleClearCompare}
        onSeeDetail={(prod) => setDetailProduct(prod)}
        onOpenCompare={() => setIsCompareOpen(true)}
      />

      <div className="mt-4 pb-[env(safe-area-inset-bottom)]">
        <ChatInput onSend={handleSend} disabled={pending} />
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
    </>
  );
}
