"use client";

import { useEffect, useRef } from "react";
import { Scale, X } from "lucide-react";
import { CheckoutConfirm } from "@/components/CheckoutConfirm";
import type { ChatMessage } from "@/components/chat/types";
import { ProductCard } from "@/components/product/ProductCard";
import { ProductCarousel } from "@/components/product/ProductCarousel";
import type { SelectedProduct } from "@/components/product/types";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Product } from "@/lib/catalog";
import type { Candidate } from "@/lib/agent/candidates";
import { PERSONALITIES, type Personality } from "@/lib/chat/personalities";
import { friendlyError, shortProductTitle } from "@/lib/product-title";
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/ucp/types";

function pickLabel(text: string) {
  const match = text.match(/^I want this:\s*(.+)$/i);
  return match?.[1]?.trim() ?? null;
}

function UserBubble({ text }: { text: string }) {
  const pick = pickLabel(text);
  if (pick) {
    return (
      <div className="max-w-[70%] rounded-[22px] bg-[#f4f4f4] px-4 py-2.5">
        <p className="text-[11px] text-muted-foreground">This one</p>
        <p className="text-[15px] font-medium leading-5 text-foreground">{shortProductTitle(pick)}</p>
      </div>
    );
  }
  return (
    <div className="max-w-[70%] rounded-[22px] bg-[#f4f4f4] px-5 py-2.5 text-base leading-7 text-foreground">
      {text}
    </div>
  );
}

function shortenReply(reply: string | undefined, shop: Candidate[]) {
  if (!reply) return reply;
  let text = reply;
  for (const row of shop) {
    const full = row.product.name;
    if (full.length > 36 && text.includes(full)) {
      text = text.split(full).join(shortProductTitle(full));
    }
  }
  return text;
}

function liveCandidates(candidates?: Candidate[]) {
  return (candidates ?? []).filter((row) => row.product.source === "quickcommerce");
}

type ChatMessageListProps = {
  messages: ChatMessage[];
  onSuggest?: (utterance: string) => void;
  onChoose?: (product: Product) => void;
  personality?: Personality;
  onPersonality?: (id: string) => void;
  selectedProduct?: SelectedProduct | null;
  comparedProductIds?: string[];
  checkoutSession?: UcpCheckoutSession | null;
  isCheckoutLoading?: boolean;
  onChooseProduct?: (product: Product) => void;
  onDeselectProduct?: () => void;
  onUpdateVariant?: (type: string, value: string) => void;
  onUpdateQuantity?: (qty: number) => void;
  onStartCheckout?: () => void;
  onConfirmCheckout?: (payment?: RazorpayPaymentProof) => void;
  onCancelCheckout?: () => void;
  onToggleCompare?: (product: Product) => void;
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
        <h1 className="text-center text-[28px] font-semibold tracking-tight text-foreground">
          What's on your mind?
        </h1>
        {personality && !chatgptLike ? (
          <p className="mt-2 max-w-md text-center text-sm text-muted-foreground">{personality.blurb}</p>
        ) : null}
        <div className="mt-6 flex w-full max-w-xl flex-wrap justify-center gap-2">
          {PERSONALITIES.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`rounded-full px-3 py-1.5 text-sm ${
                personality?.id === item.id
                  ? "bg-[#f4f4f4] font-medium text-foreground"
                  : "text-muted-foreground hover:bg-[#f4f4f4] hover:text-foreground"
              }`}
              onClick={() => onPersonality?.(item.id)}
            >
              {item.short}
            </button>
          ))}
        </div>
        <div className="mt-5 grid w-full max-w-xl grid-cols-1 gap-2 sm:grid-cols-2">
          {starters.map((starter) => (
            <button
              key={starter}
              type="button"
              className="rounded-2xl border border-[#e5e5e5] bg-white px-4 py-3 text-left text-sm leading-6 text-foreground hover:bg-[#f9f9f9]"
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
    <div className="flex min-h-0 flex-1 flex-col">
    <div ref={listRef} className="relative min-h-0 flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 px-4 py-6">
        {messages.map((message) => {
          if (message.role === "user") {
            return (
              <div key={message.id} className="flex justify-end">
                <UserBubble text={message.text} />
              </div>
            );
          }

          if (message.role === "loading") {
            return (
              <div key={message.id} className="flex items-center gap-3">
                <div className="flex h-6 items-center gap-1" aria-label="Thinking">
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
                {friendlyError(message.error)}
              </p>
            );
          }

          const shop = liveCandidates(message.candidates);

          return (
            <div key={message.id} className="flex gap-4">
              <div className="min-w-0 flex-1 space-y-3">
                <p className="whitespace-pre-wrap text-base leading-7 text-foreground">
                  {shortenReply(message.reply, shop)}
                </p>
                {shop.length > 0 ? (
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
                                : "w-[256px]"
                            } snap-start shrink-0 space-y-1.5 transition-all duration-300`}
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
                                  onToggleCompare={() => onToggleCompare?.(candidate.product)}
                                  onUpdateVariant={onUpdateVariant}
                                  onUpdateQuantity={onUpdateQuantity}
                                  onStartCheckout={onStartCheckout}
                                />
                              </>
                            )}
                          </div>
                        );
                      })}
                    </ProductCarousel>
                    {(() => {
                      const hero = shop.find((candidate) => candidate.suitsYou);
                      if (!hero) return null;
                      return (
                        <div className="max-w-md rounded-2xl bg-[#f4f4f4] px-3.5 py-2.5">
                          <p className="text-[11px] text-muted-foreground">Suits you</p>
                          <p className="text-sm font-medium leading-5 text-foreground">
                            {shortProductTitle(hero.product.name)}
                          </p>
                          {hero.suitWhy ? (
                            <p className="mt-0.5 text-xs text-muted-foreground">{hero.suitWhy}</p>
                          ) : null}
                        </div>
                      );
                    })()}
                  </>
                ) : null}
                {message.followUps && message.followUps.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {message.followUps.map((followUp) => (
                      <button
                        key={followUp}
                        type="button"
                        className="rounded-full border border-[#e5e5e5] bg-white px-3 py-1.5 text-xs text-foreground hover:bg-[#f4f4f4]"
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
      </div>

      {comparedProductIds.length > 0 ? (
        <div className="z-10 mx-auto mb-1 flex w-[calc(100%-2rem)] max-w-3xl shrink-0 items-center justify-between gap-2 rounded-2xl bg-[#f4f4f4] px-3 py-2">
          <div className="flex items-center gap-2 text-xs text-foreground">
            <Scale className="h-4 w-4 text-foreground/60" />
            <span>
              Comparing <strong>{comparedProductIds.length}</strong> / 3
              {comparedProductIds.length >= 3 ? " · max" : ""}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              className="h-7 rounded-full px-3 text-xs"
              onClick={onOpenCompare}
            >
              View comparison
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
