"use client";

import { useEffect, useRef } from "react";
import { Scale, Sparkles, X } from "lucide-react";
import { CheckoutConfirm } from "@/components/CheckoutConfirm";
import type { ChatMessage } from "@/components/chat/types";
import { MemoryStrip } from "@/components/chat/MemoryStrip";
import { ProductCard } from "@/components/product/ProductCard";
import { ProductCarousel } from "@/components/product/ProductCarousel";
import { ProductCompare } from "@/components/product/ProductCompare";
import type { SelectedProduct } from "@/components/product/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Product } from "@/lib/catalog";
import type { Candidate } from "@/lib/agent/candidates";
import type { HistoryDepth } from "@/lib/chat/history-talk";
import { PERSONALITIES, type Personality } from "@/lib/chat/personalities";
import type { UcpCheckoutSession } from "@/lib/ucp/types";

function liveCandidates(candidates?: Candidate[]) {
  return (candidates ?? []).filter((row) => row.product.source === "quickcommerce");
}

type ChatMessageListProps = {
  messages: ChatMessage[];
  onSuggest?: (utterance: string) => void;
  onChoose?: (product: Product) => void;
  personality?: Personality;
  onPersonality?: (id: string) => void;
  facts?: string[];
  depth?: HistoryDepth;
  selectedProduct?: SelectedProduct | null;
  comparedProductIds?: string[];
  checkoutSession?: UcpCheckoutSession | null;
  isCheckoutLoading?: boolean;
  onChooseProduct?: (product: Product) => void;
  onDeselectProduct?: () => void;
  onUpdateVariant?: (type: string, value: string) => void;
  onUpdateQuantity?: (qty: number) => void;
  onStartCheckout?: () => void;
  onConfirmCheckout?: () => void;
  onCancelCheckout?: () => void;
  onToggleCompare?: (productId: string) => void;
  onClearCompare?: () => void;
  onSeeDetail?: (product: Product) => void;
  onOpenCompare?: () => void;
};

export function ChatMessageList({
  messages = [],
  onSuggest,
  onChoose,
  personality,
  onPersonality,
  facts = [],
  depth = "new",
  selectedProduct,
  comparedProductIds = [],
  checkoutSession,
  isCheckoutLoading = false,
  onChooseProduct,
  onDeselectProduct,
  onUpdateVariant,
  onUpdateQuantity,
  onStartCheckout,
  onConfirmCheckout,
  onCancelCheckout,
  onToggleCompare,
  onClearCompare,
  onSeeDetail,
  onOpenCompare,
}: ChatMessageListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const empty =
    !messages.some((message) => message.role === "user") &&
    (messages.length === 0 || messages[0]?.id === "greet" || messages[0]?.id === "welcome");
  const starters = personality?.starters ?? [
    "What should I buy this week?",
    "Amul milk",
    "Women’s kurti under 500",
    "Formal shoes for an interview",
  ];
  const chatgptLike = personality?.id === "ava" || personality?.id === "chatgpt";
  const pickProduct = onChooseProduct ?? onChoose;

  useEffect(() => {
    if (empty) return;
    const root = listRef.current;
    if (root) {
      root.scrollTop = root.scrollHeight;
      return;
    }
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, empty, checkoutSession, isCheckoutLoading]);

  if (empty) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4">
        <h1 className="text-center text-[32px] font-semibold tracking-tight text-foreground">
          {personality?.id === "chatgpt"
            ? "Hey, I’m here — talk to me."
            : chatgptLike
              ? "What’s on your mind?"
              : personality?.name || "What are you shopping for?"}
        </h1>
        {personality && !chatgptLike ? (
          <p className="mt-2 max-w-md text-center text-sm text-muted-foreground">{personality.blurb}</p>
        ) : null}
        <div className="mt-5 w-full max-w-xl">
          <MemoryStrip facts={facts} depth={depth} />
        </div>
        <div className="mt-6 flex w-full max-w-xl flex-wrap justify-center gap-2">
          {PERSONALITIES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`rounded-full border px-3 py-1.5 text-xs ${
                personality?.id === item.id
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-card text-foreground hover:bg-muted"
              }`}
              onClick={() => onPersonality?.(item.id)}
            >
              {item.short}
            </button>
          ))}
        </div>
        <div className="mt-6 grid w-full max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
          {starters.map((starter) => (
            <button
              key={starter}
              type="button"
              className="rounded-2xl border border-border bg-card px-4 py-3 text-left text-sm text-foreground shadow-sm transition hover:bg-muted"
              onClick={() => onSuggest?.(starter)}
            >
              {starter}
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div ref={listRef} className="relative min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 px-4 py-6">
        {facts.length > 0 ? (
          <div className="flex justify-center">
            <MemoryStrip facts={facts} depth={depth} compact />
          </div>
        ) : null}
        {messages.map((message) => {
          if (message.role === "user") {
            return (
              <div key={message.id} className="flex justify-end">
                <div className="max-w-[80%] rounded-3xl bg-secondary px-5 py-2.5 text-[15px] leading-relaxed text-foreground">
                  {message.text}
                </div>
              </div>
            );
          }

          if (message.role === "loading") {
            return (
              <div key={message.id} className="flex items-center gap-3">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
                  <Sparkles className="h-3.5 w-3.5" />
                </div>
                <div className="flex h-7 items-center gap-1 rounded-full bg-muted px-2.5" aria-label="Thinking">
                  <span className="thinking-dot" />
                  <span className="thinking-dot" />
                  <span className="thinking-dot" />
                </div>
              </div>
            );
          }

          if (message.error) {
            return (
              <p key={message.id} className="text-sm text-destructive">
                {message.error}
              </p>
            );
          }

          const shop = liveCandidates(message.candidates);

          return (
            <div key={message.id} className="flex gap-3">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-foreground text-background">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0 flex-1 space-y-3">
                <p className="whitespace-pre-wrap text-[15px] leading-7 text-foreground">
                  {message.reply}
                </p>
                {message.compareView && shop.length > 1 ? (
                  <ProductCompare candidates={shop} onChoose={pickProduct} />
                ) : shop.length > 0 ? (
                  <>
                    <ProductCarousel>
                      {shop.map((candidate) => {
                        const isChosen = selectedProduct?.productId === candidate.product.id;
                        const isCompared = comparedProductIds.includes(candidate.product.id);
                        const isCardInCheckout =
                          isChosen && (Boolean(checkoutSession) || isCheckoutLoading);

                        return (
                          <div
                            key={candidate.product.id}
                            className={`${
                              isCardInCheckout && checkoutSession
                                ? "w-[340px] sm:w-[380px]"
                                : "w-[248px]"
                            } shrink-0 space-y-1.5 transition-all duration-300`}
                          >
                            {isCardInCheckout && checkoutSession ? (
                              <CheckoutConfirm
                                session={checkoutSession}
                                product={{
                                  id: candidate.product.id,
                                  name: candidate.product.name,
                                  price: candidate.product.price,
                                  imageUrl: candidate.product.image_url,
                                  category: candidate.product.category,
                                }}
                                selectedVariant={
                                  selectedProduct?.selectedVariants &&
                                  Object.keys(selectedProduct.selectedVariants).length > 0
                                    ? Object.entries(selectedProduct.selectedVariants)
                                        .map(([k, v]) => `${k}: ${v}`)
                                        .join(", ")
                                    : undefined
                                }
                                merchantName={candidate.product.merchant || "ACP Partner Merchant"}
                                deliveryEstimate={
                                  candidate.product.eta
                                    ? `Get it in ${candidate.product.eta.replace(/^in\s+/i, "")}`
                                    : undefined
                                }
                                onConfirm={onConfirmCheckout}
                                onCancel={onCancelCheckout}
                                isSubmitting={isCheckoutLoading}
                              />
                            ) : isCardInCheckout && isCheckoutLoading ? (
                              <div className="flex h-[320px] flex-col items-center justify-center space-y-3 rounded-xl border bg-card p-4">
                                <Skeleton className="h-6 w-3/4" />
                                <Skeleton className="h-4 w-1/2" />
                                <Skeleton className="h-24 w-full" />
                                <p className="mt-2 animate-pulse text-xs font-semibold text-primary">
                                  Creating Checkout Session...
                                </p>
                              </div>
                            ) : (
                              <>
                                <ProductCard
                                  product={candidate.product}
                                  isChosen={isChosen}
                                  isCompared={isCompared}
                                  suitsYou={candidate.suitsYou}
                                  selectedVariants={
                                    isChosen ? selectedProduct.selectedVariants : undefined
                                  }
                                  quantity={isChosen ? selectedProduct.quantity : 1}
                                  onChoose={() => pickProduct?.(candidate.product)}
                                  onDeselect={onDeselectProduct}
                                  onSeeDetail={() => onSeeDetail?.(candidate.product)}
                                  onToggleCompare={() => onToggleCompare?.(candidate.product.id)}
                                  onUpdateVariant={onUpdateVariant}
                                  onUpdateQuantity={onUpdateQuantity}
                                  onStartCheckout={onStartCheckout}
                                />
                                {candidate.reasoning ? (
                                  <p className="px-0.5 text-xs text-muted-foreground">
                                    {candidate.reasoning}
                                  </p>
                                ) : null}
                                {candidate.tradeoff ? (
                                  <p className="px-0.5 text-xs text-amber-700">{candidate.tradeoff}</p>
                                ) : null}
                              </>
                            )}
                          </div>
                        );
                      })}
                    </ProductCarousel>
                    {shop.find((candidate) => candidate.suitsYou)?.suitWhy ? (
                      <p className="text-sm text-muted-foreground">
                        Suits you: {shop.find((candidate) => candidate.suitsYou)?.product.name}
                        {" · "}
                        {shop.find((candidate) => candidate.suitsYou)?.suitWhy}
                      </p>
                    ) : null}
                  </>
                ) : null}
                {message.followUps && message.followUps.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {message.followUps.map((followUp) => (
                      <button
                        key={followUp}
                        type="button"
                        className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-muted"
                        onClick={() => onSuggest?.(followUp)}
                      >
                        {followUp}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      {comparedProductIds.length > 0 ? (
        <div className="sticky bottom-2 z-10 mx-auto mt-auto flex w-full max-w-3xl items-center justify-between gap-2 rounded-lg border border-primary/20 bg-background/95 p-2.5 shadow-lg backdrop-blur">
          <div className="flex items-center gap-2 text-xs font-medium">
            <Scale className="h-4 w-4 text-primary" />
            <span>
              Comparing <strong className="text-foreground">{comparedProductIds.length}</strong> / 3 items
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="default"
              className="h-7 gap-1 text-xs font-semibold"
              onClick={onOpenCompare}
            >
              View Comparison
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
              onClick={onClearCompare}
              title="Clear comparison list"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
