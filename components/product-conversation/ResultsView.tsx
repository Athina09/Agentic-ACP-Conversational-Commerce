"use client";

import { useMemo, useState } from "react";
import { AlertCircle, Scale, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RankedProductCard } from "@/components/product-conversation/RankedProductCard";
import { ProductDetailModal } from "@/components/product/ProductDetailModal";
import { ProductCompareModal } from "@/components/product/ProductCompareModal";
import { GuidedCheckoutDialog } from "@/components/product-conversation/GuidedCheckoutDialog";
import { BudgetTracker } from "@/components/spend/BudgetTracker";
import { useGuidedCheckout } from "@/hooks/product-conversation/use-guided-checkout";
import { normalizedToProduct } from "@/lib/domain/product-conversation/adapt";
import type { Product } from "@/lib/domain/product";
import type { ConversationSearchResponse } from "@/lib/infrastructure/http/product-conversation";

type Props = {
  outcome: ConversationSearchResponse;
  onModify: () => void;
  onRetry: () => void;
};

export function ResultsView({ outcome, onModify, onRetry }: Props) {
  const empty = outcome.products.length === 0;
  const providerUnavailable = outcome.diagnostics.providerNotes.length > 0 ||
    outcome.diagnostics.perQuery.some((query) => !query.ok);
  const merchantQuery = encodeURIComponent(outcome.queries[0] || "");

  // Guided-search picks are ephemeral `NormalizedProduct`s — adapt them once to the
  // shared `Product` shape so the same detail / compare modals work here.
  const products = useMemo(
    () => outcome.products.map((ranked) => normalizedToProduct(ranked.product)),
    [outcome.products]
  );
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  const [openId, setOpenId] = useState<string | null>(null);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);
  // Budget intelligence: headline the all-in (base + tax + shipping) price by
  // default; the shopper can flip back to bare list prices.
  const [showLandedCost, setShowLandedCost] = useState(true);
  const checkout = useGuidedCheckout();

  const openProduct = openId ? byId.get(openId) ?? null : null;
  const compareProducts = compareIds
    .map((id) => byId.get(id))
    .filter((p): p is Product => Boolean(p));

  // "Choose" -> mark the pick and drop straight into checkout (UCP session + Razorpay).
  function choose(id: string) {
    const product = byId.get(id);
    if (!product) return;
    if (product.source === "scrape" && product.deeplink) {
      const url = new URL(product.deeplink);
      if (url.protocol === "https:") window.open(url.href, "_blank", "noopener,noreferrer");
      return;
    }
    setChosenId(id);
    setOpenId(null);
    setCompareOpen(false);
    void checkout.start(product);
  }

  function toggleCompare(id: string) {
    setCompareIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length >= 4 ? prev : [...prev, id]
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            {empty ? (providerUnavailable ? "Live product search is unavailable" : "No matches yet") : `${outcome.products.length} picks for you`}
          </h2>
          {outcome.preferenceSummary ? (
            <p className="text-xs text-muted-foreground">{outcome.preferenceSummary}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {!empty ? (
            <button
              type="button"
              role="switch"
              aria-checked={showLandedCost}
              onClick={() => setShowLandedCost((v) => !v)}
              className="inline-flex items-center gap-2 rounded-full border border-[#e5e5e5] bg-white px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              title="Show price with estimated tax + shipping"
            >
              <span
                className={`relative h-4 w-7 shrink-0 rounded-full transition-colors ${
                  showLandedCost ? "bg-foreground" : "bg-[#d4d4d4]"
                }`}
              >
                <span
                  className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${
                    showLandedCost ? "left-3.5" : "left-0.5"
                  }`}
                />
              </span>
              All-in price
            </button>
          ) : null}
          <Button type="button" size="sm" variant="outline" onClick={onModify} className="gap-1.5">
            <Search className="h-3.5 w-3.5" />
            Modify preferences
          </Button>
        </div>
      </div>

      {empty ? (
        <div className="rounded-2xl border border-[#e5e5e5] bg-white p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-foreground">
            <AlertCircle className="h-4 w-4 text-amber-600" />
            {providerUnavailable
              ? "Some product sources could not be reached. Your preferences are saved."
              : "No matching products were found for these preferences."}
          </p>
          {outcome.relaxSuggestions.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
              {outcome.relaxSuggestions.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
          ) : null}
          {providerUnavailable && merchantQuery ? (
            <div className="mt-3 space-y-2 text-sm">
              <p className="text-muted-foreground">Search directly on a merchant while live search is unavailable. Check price and specifications there.</p>
              <div className="flex gap-4">
                <a className="underline" href={`https://www.amazon.in/s?k=${merchantQuery}`} target="_blank" rel="noopener noreferrer">Search Amazon</a>
                <a className="underline" href={`https://www.flipkart.com/search?q=${merchantQuery}`} target="_blank" rel="noopener noreferrer">Search Flipkart</a>
              </div>
            </div>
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
            <RankedProductCard
              key={ranked.product.id}
              ranked={ranked}
              rank={index + 1}
              showLandedCost={showLandedCost}
              isChosen={chosenId === ranked.product.id}
              isCompared={compareIds.includes(ranked.product.id)}
              onOpen={() => setOpenId(ranked.product.id)}
              onChoose={() => choose(ranked.product.id)}
              onToggleCompare={() => toggleCompare(ranked.product.id)}
            />
          ))}
        </div>
      )}

      {compareProducts.length > 0 ? (
        <div className="sticky bottom-16 z-10 flex items-center justify-between gap-2 rounded-full border border-[#e5e5e5] bg-white px-3 py-2 shadow-sm">
          <span className="text-xs font-medium text-foreground">
            {compareProducts.length} to compare
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              className="h-7 gap-1.5 rounded-full px-3 text-xs"
              onClick={() => setCompareOpen(true)}
              disabled={compareProducts.length < 2}
            >
              <Scale className="h-3.5 w-3.5" />
              Compare
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="h-7 w-7 rounded-full"
              onClick={() => setCompareIds([])}
              aria-label="Clear compare"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      ) : null}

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

      {!empty ? (
        <div className="border-t border-black/[0.06] pt-3">
          <BudgetTracker compact refreshKey={checkout.stage === "done" ? "paid" : "idle"} />
        </div>
      ) : null}

      <ProductDetailModal
        product={openProduct}
        open={openId !== null}
        onOpenChange={(next) => setOpenId(next ? openId : null)}
        isChosen={openProduct ? chosenId === openProduct.id : false}
        onChoose={(p) => choose(p.id)}
        relatedProducts={products.filter((p) => p.id !== openId).slice(0, 8)}
        onSelectRelated={(p) => setOpenId(p.id)}
      />

      <ProductCompareModal
        products={compareProducts}
        open={compareOpen}
        onOpenChange={setCompareOpen}
        selectedProductId={chosenId}
        onChoose={(p) => choose(p.id)}
        onRemoveCompare={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
        onClearAll={() => {
          setCompareIds([]);
          setCompareOpen(false);
        }}
      />

      <GuidedCheckoutDialog checkout={checkout} />
    </div>
  );
}
