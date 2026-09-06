"use client";

import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SearchingState({ queries }: { queries: string[] }) {
  return (
    <div
      className="rounded-2xl border border-[#e5e5e5] bg-white p-4"
      role="status"
      aria-live="polite"
    >
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Searching stores…
      </p>
      {queries.length > 0 ? (
        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
          {queries.slice(0, 5).map((q) => (
            <li key={q} className="font-mono">
              • {q}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-2xl border border-destructive/30 bg-destructive/5 p-4" role="alert">
      <p className="flex items-center gap-2 text-sm font-medium text-foreground">
        <AlertTriangle className="h-4 w-4 text-destructive" />
        {message}
      </p>
      <Button type="button" size="sm" variant="outline" className="mt-3" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
