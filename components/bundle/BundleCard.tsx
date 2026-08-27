"use client";

import type { BundleResult } from "@/lib/agent/compose-bundle";
import type { Product } from "@/lib/domain/product";
import { formatINR } from "@/lib/domain/market";
import { ProductCard } from "@/components/product/ProductCard";
import { Button } from "@/components/ui/button";
import { ShoppingBag, Sparkles, AlertCircle, CheckCircle2 } from "lucide-react";

export interface BundleCardProps {
  bundle: BundleResult;
  onCheckoutBundle: (products: Product[]) => void;
  isCheckoutLoading?: boolean;
}

export function BundleCard({
  bundle,
  onCheckoutBundle,
  isCheckoutLoading = false,
}: BundleCardProps) {
  const products = bundle.items.map((i) => i.product);
  const totalCost = bundle.totalCost;
  const budgetMax = bundle.budgetMax;
  const budgetRemaining = bundle.budgetRemaining;
  const percentUsed =
    budgetMax && budgetMax > 0
      ? Math.min(100, Math.round((totalCost / budgetMax) * 100))
      : 100;

  return (
    <div className="w-full max-w-4xl space-y-4 rounded-2xl border border-[#e5e5e5] bg-gradient-to-b from-white to-[#fafafa] p-4 sm:p-5 shadow-sm">
      {/* Header with Title & Budget Indicator */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-[#eee] pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Sparkles className="h-3.5 w-3.5" />
            </span>
            <h3 className="text-base font-semibold text-foreground">
              Composed Multi-Item Bundle
            </h3>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {bundle.items.length} items selected across categories
          </p>
        </div>

        {/* Budget Summary Badge / Progress */}
        <div className="flex flex-col items-start sm:items-end">
          <div className="flex items-center gap-1.5 text-sm font-bold text-foreground">
            <span>Total: {formatINR(totalCost)}</span>
            {budgetMax ? (
              <span className="text-xs font-normal text-muted-foreground">
                of {formatINR(budgetMax)} budget
              </span>
            ) : null}
          </div>

          {budgetMax ? (
            <div className="mt-1 flex items-center gap-2">
              <div className="h-2 w-32 overflow-hidden rounded-full bg-secondary">
                <div
                  className={`h-full transition-all duration-500 ${
                    percentUsed <= 100 ? "bg-emerald-500" : "bg-amber-500"
                  }`}
                  style={{ width: `${percentUsed}%` }}
                />
              </div>
              <span className="text-[11px] font-medium text-emerald-600">
                {budgetRemaining > 0
                  ? `${formatINR(budgetRemaining)} left`
                  : "Within budget"}
              </span>
            </div>
          ) : null}
        </div>
      </div>

      {/* Notes / Explanation if any */}
      {bundle.notes ? (
        <div className="flex items-start gap-2 rounded-xl bg-amber-50/80 border border-amber-200/60 p-3 text-xs text-amber-900">
          <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
          <div>
            <p className="font-medium">Bundle Allocation Note</p>
            <p className="mt-0.5 text-amber-800">{bundle.notes}</p>
          </div>
        </div>
      ) : null}

      {/* Bundle Items Grid / Carousel */}
      <div className="flex gap-3 overflow-x-auto pb-2 pt-1 snap-x">
        {bundle.items.map((item) => (
          <div
            key={`${item.category}-${item.product.id}`}
            className="flex flex-col space-y-1.5 snap-start shrink-0"
          >
            <div className="flex items-center justify-between px-1 text-[11px]">
              <span className="font-semibold uppercase tracking-wider text-muted-foreground">
                {item.category}
              </span>
              <span className="flex items-center gap-1 font-medium text-emerald-600">
                <CheckCircle2 className="h-3 w-3" /> Selected
              </span>
            </div>
            <ProductCard product={item.product} />
            <p className="w-[256px] text-[11px] text-muted-foreground px-1 truncate" title={item.reasoning}>
              {item.reasoning}
            </p>
          </div>
        ))}
      </div>

      {/* Checkout Action Footer */}
      <div className="flex items-center justify-between border-t border-[#eee] pt-3">
        <div className="text-xs text-muted-foreground">
          Pay once for the entire set GST included
        </div>
        <Button
          type="button"
          onClick={() => onCheckoutBundle(products)}
          disabled={isCheckoutLoading || products.length === 0}
          className="rounded-xl px-5 font-semibold text-white shadow transition-all hover:opacity-90"
        >
          <ShoppingBag className="mr-2 h-4 w-4" />
          {isCheckoutLoading
            ? "Creating Checkout..."
            : `Checkout entire bundle (${formatINR(totalCost)})`}
        </Button>
      </div>
    </div>
  );
}
