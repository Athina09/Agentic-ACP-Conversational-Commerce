"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";
import { PERSONALITIES, type Personality } from "@/lib/domain/chat/personalities";

export function ChatEmptyState({
  personality,
  onPersonality,
  onSuggest,
}: {
  personality?: Personality;
  onPersonality?: (id: string) => void;
  onSuggest?: (utterance: string) => void;
}) {
  const starters = personality?.starters ?? [
    "What should I buy this week?",
    "Amul milk",
    "Women’s kurti under 500",
    "Formal shoes for an interview",
  ];
  const chatgptLike = personality?.id === "ava" || personality?.id === "chatgpt";

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4">
      <h1 className="text-center text-[28px] font-semibold tracking-tight text-foreground">
        What&apos;s on your mind?
      </h1>
      {personality && !chatgptLike ? (
        <p className="mt-2 max-w-md text-center text-sm text-muted-foreground">{personality.blurb}</p>
      ) : (
        <p className="mt-2 max-w-md text-center text-sm text-muted-foreground">
          Personal shopper — remembers brands, sizes, colours, and past orders. English, Hinglish, and Tanglish are fine.
        </p>
      )}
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
      <Link
        href="/assistant"
        className="mt-4 inline-flex items-center gap-1.5 rounded-full border border-[#e5e5e5] px-3.5 py-1.5 text-xs font-medium text-foreground hover:bg-[#f4f4f4]"
      >
        <Sparkles className="h-3.5 w-3.5" />
        Try guided product search
      </Link>
    </div>
  );
}
