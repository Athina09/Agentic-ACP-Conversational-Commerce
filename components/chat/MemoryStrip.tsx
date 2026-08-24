"use client";

import type { HistoryDepth } from "@/lib/chat/history-talk";

type MemoryStripProps = {
  facts: string[];
  depth: HistoryDepth;
  compact?: boolean;
};

const DEPTH_LABEL: Record<HistoryDepth, string> = {
  new: "Just starting",
  warming: "Remembering a little",
  growing: "Using more of your chats",
  deep: "Using your full history",
};

export function MemoryStrip({ facts, depth, compact = false }: MemoryStripProps) {
  if (facts.length === 0 && depth === "new") return null;
  return (
    <div className={`w-full ${compact ? "" : "max-w-3xl"}`}>
      <p className="mb-2 text-center text-[11px] uppercase tracking-wide text-muted-foreground">
        {DEPTH_LABEL[depth]}
      </p>
      {facts.length > 0 ? (
        <div className="flex flex-wrap justify-center gap-1.5">
          {facts.map((fact) => (
            <span
              key={fact}
              className="max-w-[240px] truncate rounded-full border border-border bg-card px-2.5 py-1 text-[11px] text-muted-foreground"
            >
              {fact}
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
