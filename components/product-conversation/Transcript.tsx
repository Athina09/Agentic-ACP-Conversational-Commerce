"use client";

import { useEffect, useRef } from "react";
import type { TranscriptEntry } from "@/hooks/product-conversation/use-product-conversation";

export function Transcript({ entries, busy }: { entries: TranscriptEntry[]; busy?: boolean }) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [entries, busy]);

  return (
    <div className="flex flex-col gap-4" role="log" aria-live="polite" aria-label="Conversation">
      {entries.map((entry) =>
        entry.role === "user" ? (
          <div key={entry.id} className="flex justify-end">
            <p className="max-w-[80%] rounded-[20px] bg-[#f4f4f4] px-4 py-2.5 text-[15px] leading-6 text-foreground">
              {entry.text}
            </p>
          </div>
        ) : (
          <div key={entry.id} className="flex justify-start">
            <p className="max-w-[85%] text-[15px] leading-6 text-foreground">{entry.text}</p>
          </div>
        )
      )}
      {busy ? (
        <div className="flex items-center gap-1" aria-label="Thinking">
          <span className="h-2 w-2 animate-pulse rounded-full bg-foreground/40" />
          <span className="h-2 w-2 animate-pulse rounded-full bg-foreground/40 [animation-delay:150ms]" />
          <span className="h-2 w-2 animate-pulse rounded-full bg-foreground/40 [animation-delay:300ms]" />
        </div>
      ) : null}
      <div ref={endRef} />
    </div>
  );
}
