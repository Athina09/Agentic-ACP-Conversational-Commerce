"use client";

import type { ChatMessage } from "@/components/chat/types";
import { ProductCard } from "@/components/product/ProductCard";
import { ProductCarousel } from "@/components/product/ProductCarousel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatINR } from "@/lib/india";

const SUGGESTIONS = [
  "formal shoes for an interview under 4000",
  "cotton kurta for Diwali under 2000",
  "monsoon umbrella, tomorrow delivery",
  "kolhapuri chappals under 1500",
];

type ChatMessageListProps = {
  messages: ChatMessage[];
  onSuggest?: (utterance: string) => void;
};

export function ChatMessageList({ messages = [], onSuggest }: ChatMessageListProps) {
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
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto rounded-lg border border-border bg-muted/20 p-3">
      {messages.map((message) => {
        if (message.role === "user") {
          return (
            <div key={message.id} className="ml-8 rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">
              {message.text}
            </div>
          );
        }

        if (message.role === "loading") {
          return (
            <div key={message.id} className="mr-8 space-y-2 rounded-lg bg-background p-3">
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
            <div key={message.id} className="mr-8 rounded-lg border border-destructive/40 bg-background px-3 py-2 text-sm text-destructive">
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
              {message.candidates && message.candidates.length > 0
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
                {message.candidates.map((candidate) => (
                  <div key={candidate.product.id} className="w-[248px] shrink-0 space-y-1.5">
                    <ProductCard product={candidate.product} />
                    <p className="px-0.5 text-xs text-muted-foreground">
                      {candidate.reasoning}
                    </p>
                    {candidate.tradeoff ? (
                      <p className="px-0.5 text-xs text-amber-700">{candidate.tradeoff}</p>
                    ) : null}
                  </div>
                ))}
              </ProductCarousel>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
