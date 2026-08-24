"use client";

import { useEffect, useRef } from "react";
import type { ChatMessage } from "@/components/chat/types";
import { ProductCard } from "@/components/product/ProductCard";
import { ProductCarousel } from "@/components/product/ProductCarousel";
import type { SelectedProduct } from "@/components/product/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { Product } from "@/lib/catalog";
import { formatINR } from "@/lib/india";
import { Scale, X } from "lucide-react";

const SUGGESTIONS = [
  "formal shoes for an interview under 4000",
  "cotton kurta for Diwali under 2000",
  "monsoon umbrella, tomorrow delivery",
  "kolhapuri chappals under 1500",
];

type ChatMessageListProps = {
  messages: ChatMessage[];
  onSuggest?: (utterance: string) => void;
  selectedProduct?: SelectedProduct | null;
  comparedProductIds?: string[];
  onChooseProduct?: (product: Product) => void;
  onDeselectProduct?: () => void;
  onUpdateVariant?: (type: string, value: string) => void;
  onUpdateQuantity?: (qty: number) => void;
  onToggleCompare?: (productId: string) => void;
  onClearCompare?: () => void;
  onSeeDetail?: (product: Product) => void;
  onOpenCompare?: () => void;
};

export function ChatMessageList({
  messages = [],
  onSuggest,
  selectedProduct,
  comparedProductIds = [],
  onChooseProduct,
  onDeselectProduct,
  onUpdateVariant,
  onUpdateQuantity,
  onToggleCompare,
  onClearCompare,
  onSeeDetail,
  onOpenCompare,
}: ChatMessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  if (messages.length === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/40 px-4 py-10">
        <p className="text-center text-sm text-muted-foreground">
          Try a search shoppers in India actually type.
        </p>
        <div className="mt-4 flex max-w-lg flex-wrap justify-center gap-2">
          {SUGGESTIONS.map((suggestion) => (
            <Button
              key={suggestion}
              type="button"
              variant="outline"
              size="sm"
              className="h-auto whitespace-normal px-3 py-1.5 text-left text-xs"
              onClick={() => onSuggest?.(suggestion)}
            >
              {suggestion}
            </Button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-muted/20 p-3">
      {messages.map((message) => {
        if (message.role === "user") {
          return (
            <div
              key={message.id}
              className="ml-8 rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground"
            >
              {message.text}
            </div>
          );
        }

        if (message.role === "loading") {
          return (
            <div
              key={message.id}
              className="mr-8 space-y-2 rounded-lg bg-background p-3"
            >
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <div className="flex gap-2 pt-1">
                <Skeleton className="h-36 w-[248px]" />
                <Skeleton className="h-36 w-[248px]" />
              </div>
            </div>
          );
        }

        if (message.error) {
          return (
            <div
              key={message.id}
              className="mr-8 rounded-lg border border-destructive/40 bg-background px-3 py-2 text-sm text-destructive"
            >
              {message.error}
            </div>
          );
        }

        const constraints = message.constraints;
        const constraintBits = [
          constraints?.category,
          constraints?.occasion,
          constraints?.maxPrice ? `under ${formatINR(constraints.maxPrice)}` : null,
        ].filter(Boolean);

        return (
          <div key={message.id} className="mr-8 space-y-3 rounded-lg bg-background p-3">
            <p className="text-sm text-foreground">
              {message.reply
                ? message.reply
                : message.candidates && message.candidates.length > 0
                ? `Here are ${message.candidates.length} options with GST-inclusive prices.`
                : "No strong matches in the India catalogue."}
            </p>
            {constraintBits.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {constraintBits.map((bit) => (
                  <Badge key={String(bit)} variant="outline">
                    {bit}
                  </Badge>
                ))}
              </div>
            ) : null}
            {message.candidates && message.candidates.length > 0 ? (
              <ProductCarousel>
                {message.candidates.map((candidate) => {
                  const isChosen =
                    selectedProduct?.productId === candidate.product.id;
                  const isCompared = comparedProductIds.includes(
                    candidate.product.id
                  );

                  return (
                    <div
                      key={candidate.product.id}
                      className="w-[248px] shrink-0 space-y-1.5"
                    >
                      <ProductCard
                        product={candidate.product}
                        isChosen={isChosen}
                        isCompared={isCompared}
                        selectedVariants={
                          isChosen ? selectedProduct.selectedVariants : undefined
                        }
                        quantity={isChosen ? selectedProduct.quantity : 1}
                        onChoose={() => onChooseProduct?.(candidate.product)}
                        onDeselect={onDeselectProduct}
                        onSeeDetail={() => onSeeDetail?.(candidate.product)}
                        onToggleCompare={() =>
                          onToggleCompare?.(candidate.product.id)
                        }
                        onUpdateVariant={onUpdateVariant}
                        onUpdateQuantity={onUpdateQuantity}
                      />
                      <p className="px-0.5 text-xs text-muted-foreground">
                        {candidate.reasoning}
                      </p>
                      {candidate.tradeoff ? (
                        <p className="px-0.5 text-xs text-amber-700">
                          {candidate.tradeoff}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </ProductCarousel>
            ) : null}
            {message.followUps && message.followUps.length > 0 ? (
              <div className="flex flex-wrap gap-2 pt-1">
                {message.followUps.map((followUp) => (
                  <button
                    key={followUp}
                    type="button"
                    className="rounded-full border border-border bg-card px-3 py-1 text-xs text-foreground hover:bg-muted"
                    onClick={() => onSuggest?.(followUp)}
                  >
                    {followUp}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        );
      })}

      <div ref={endRef} />

      {/* Floating Sticky Comparison Bar when products are compared */}
      {comparedProductIds.length > 0 ? (
        <div className="sticky bottom-2 z-10 mt-auto flex items-center justify-between gap-2 rounded-lg border bg-background/95 backdrop-blur p-2.5 shadow-lg border-primary/20">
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
              className="h-7 text-xs gap-1 font-semibold"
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
