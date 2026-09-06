"use client";

import { AlertCircle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RankedProductCard } from "@/components/product-conversation/RankedProductCard";
import type { ConversationSearchResponse } from "@/lib/infrastructure/http/product-conversation";

type Props = {
  outcome: ConversationSearchResponse;
  onModify: () => void;
  onRetry: () => void;
};

export function ResultsView({ outcome, onModify, onRetry }: Props) {
  const empty = outcome.products.length === 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            {empty ? "No matches yet" : `${outcome.products.length} picks for you`}
          </h2>
          {outcome.preferenceSummary ? (
            <p className="text-xs text-muted-foreground">{outcome.preferenceSummary}</p>
          ) : null}
        </div>
        <Button type="button" size="sm" variant="outline" onClick={onModify} className="gap-1.5">
          <Search className="h-3.5 w-3.5" />
          Modify preferences
        </Button>
      </div>

      {empty ? (
        <div className="rounded-2xl border border-[#e5e5e5] bg-white p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            <AlertCircle className="h-4 w-4 text-amber-600" />
            Your filters might be a little tight.
          </p>
          {outcome.relaxSuggestions.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {outcome.relaxSuggestions.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          ) : null}
          <div className="mt-3 flex gap-2">
            <Button type="button" size="sm" variant="outline" onClick={onModify}>
              Adjust preferences
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={onRetry}>
              Search again
            </Button>
          </div>
        </div>
      ) : (
        <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
          {outcome.products.map((ranked, index) => (
            <RankedProductCard key={ranked.product.id} ranked={ranked} rank={index + 1} />
          ))}
        </div>
      )}

      {outcome.diagnostics.perQuery.length > 0 ? (
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">How this was searched</summary>
          <ul className="mt-1 space-y-0.5 pl-4">
            {outcome.diagnostics.perQuery.map((q) => (
              <li key={q.query}>
                <span className="font-mono">{q.query}</span> — {q.ok ? `${q.found} found` : `failed (${q.error ?? "error"})`}
              </li>
            ))}
            {outcome.diagnostics.sources.length > 0 ? (
              <li>sources used: {outcome.diagnostics.sources.join(", ")}</li>
            ) : null}
            {outcome.diagnostics.providerNotes.map((p) => (
              <li key={p.name}>
                {p.name}: unavailable ({p.reason.replace(/_/g, " ")})
              </li>
            ))}
            <li>
              {outcome.diagnostics.deduped} duplicates merged · {outcome.diagnostics.filteredOut} filtered out
              {outcome.diagnostics.cached ? " · from cache" : ""}
            </li>
          </ul>
        </details>
      ) : null}
    </div>
  );
}
