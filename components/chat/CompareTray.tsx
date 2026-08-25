"use client";

import { Scale, X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CompareTray({
  count,
  limit = 3,
  onOpen,
  onClear,
}: {
  count: number;
  limit?: number;
  onOpen?: () => void;
  onClear?: () => void;
}) {
  if (count <= 0) return null;

  return (
    <div className="z-10 mx-auto mb-1 flex w-[calc(100%-2rem)] max-w-3xl shrink-0 items-center justify-between gap-2 rounded-2xl bg-[#f4f4f4] px-3 py-2">
      <div className="flex items-center gap-2 text-xs text-foreground">
        <Scale className="h-4 w-4 text-foreground/60" />
        <span>
          Comparing <strong>{count}</strong> / {limit}
          {count >= limit ? " · max" : ""}
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <Button type="button" size="sm" className="h-7 rounded-full px-3 text-xs" onClick={onOpen}>
          View comparison
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
          onClick={onClear}
          title="Clear comparison list"
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
