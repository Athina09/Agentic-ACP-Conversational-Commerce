"use client";

import { useEffect, useRef } from "react";
import type { ChatMessage } from "@/components/chat/types";
import { ProductCard } from "@/components/product/ProductCard";
import { ProductCarousel } from "@/components/product/ProductCarousel";
import type { Product } from "@/lib/catalog";

type ChatMessageListProps = {
  messages: ChatMessage[];
  onSuggest?: (utterance: string) => void;
  onChoose?: (product: Product) => void;
};

const STARTERS = [
  "Amul milk",
  "Women’s kurti under 500",
  "Cotton kurta for Diwali",
  "Formal shoes for an interview",
];

export function ChatMessageList({ messages = [], onSuggest, onChoose }: ChatMessageListProps) {
  const endRef = useRef<HTMLDivElement>(null);
  const empty =
    messages.length === 1 &&
    messages[0]?.role === "assistant" &&
    messages[0].id === "greet";

  useEffect(() => {
    if (!empty) endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, empty]);

  if (empty) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center px-4">
        <h1 className="text-center text-3xl font-semibold tracking-tight text-foreground">
          What are you shopping for?
        </h1>
        <div className="mt-8 grid w-full max-w-xl grid-cols-2 gap-2">
          {STARTERS.map((starter) => (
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
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6">
        {messages.map((message) => {
          if (message.role === "user") {
            return (
              <div key={message.id} className="flex justify-end">
                <div className="max-w-[80%] rounded-3xl bg-secondary px-4 py-2.5 text-[15px] leading-relaxed text-foreground">
                  {message.text}
                </div>
              </div>
            );
          }

          if (message.role === "loading") {
            return (
              <div key={message.id} className="flex gap-3">
                <div className="mt-1 h-7 w-7 shrink-0 rounded-full bg-foreground" />
                <p className="pt-1.5 text-sm text-muted-foreground">Thinking…</p>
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

          return (
            <div key={message.id} className="flex gap-3">
              <div className="mt-1 h-7 w-7 shrink-0 rounded-full bg-foreground" />
              <div className="min-w-0 flex-1 space-y-3">
                <p className="whitespace-pre-wrap text-[15px] leading-7 text-foreground">
                  {message.reply}
                </p>
                {message.candidates && message.candidates.length > 0 ? (
                  <ProductCarousel>
                    {message.candidates.map((candidate) => (
                      <ProductCard
                        key={candidate.product.id}
                        product={candidate.product}
                        onChoose={onChoose}
                      />
                    ))}
                  </ProductCarousel>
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
    </div>
  );
}
