"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Product } from "@/lib/domain/product";
import {
  deliveryDateLabel,
  discountPercent,
  formatINR,
  FREE_DELIVERY_MIN_RUPEES,
} from "@/lib/domain/market";
import { shortProductTitle } from "@/lib/domain/product-title";
import { merchantVisitUrl } from "@/lib/domain/shopping/merchant-link";
import { Camera, Check, ExternalLink, Star, Truck, MapPin } from "lucide-react";
import { LiveOverlayTryOn } from "@/components/tryon/LiveOverlayTryOn";
import { isLiveTryOnSupportedCategory } from "@/lib/tryon/classify-category";
import { ReviewSummarySection } from "@/components/product/ReviewSummarySection";
import { getProductReviewSummary } from "@/lib/reviews/summarize-reviews";

type ProductDetailModalProps = {
  product: Product | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isChosen?: boolean;
  onChoose?: (product: Product) => void;
  /** Other live picks from the same shop turn — shown as store alternatives. */
  relatedProducts?: Product[];
  onSelectRelated?: (product: Product) => void;
};

export function ProductDetailModal({
  product,
  open,
  onOpenChange,
  isChosen = false,
  onChoose,
  relatedProducts = [],
  onSelectRelated,
}: ProductDetailModalProps) {
  const [liveTryOnOpen, setLiveTryOnOpen] = useState(false);

  if (!product) return null;

  const off = discountPercent(product.price, product.mrp);
  const delivery = product.eta
    ? product.eta.replace(/^in\s+/i, "")
    : deliveryDateLabel(product.delivery_days);

  const canLiveTryOn = isLiveTryOnSupportedCategory(product.category, product.name);
  const visitUrl = merchantVisitUrl(product);

  const offers = [
    product,
    ...relatedProducts.filter((row) => row.id !== product.id),
  ].slice(0, 4);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto p-6 sm:rounded-2xl">
          <DialogHeader className="space-y-1 text-left">
            <div className="flex items-center gap-2">
              {product.merchant ? (
                <span className="text-xs font-medium text-muted-foreground">
                  {product.merchant}
                </span>
              ) : null}
              <Badge variant="secondary" className="text-[10px]">
                {product.category}
              </Badge>
            </div>
            <DialogTitle className="text-xl font-bold">{product.name}</DialogTitle>
            <DialogDescription className="sr-only">
              Detailed information for {product.name}
            </DialogDescription>
          </DialogHeader>

          <div className="mt-2 grid grid-cols-1 gap-6 md:grid-cols-2">
            <div className="relative aspect-square w-full overflow-hidden rounded-lg border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={product.image_url}
                alt={product.name}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              {off > 0 ? (
                <div className="absolute left-2 top-2 rounded-md bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">
                  {off}% OFF
                </div>
              ) : null}
            </div>

            <div className="space-y-4">
              <div className="space-y-1 border-b pb-3">
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-foreground">
                    {formatINR(product.price)}
                  </span>
                  {off > 0 ? (
                    <span className="text-sm text-muted-foreground line-through">
                      {formatINR(product.mrp)}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-muted-foreground">Inclusive of all taxes & GST</p>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 font-semibold text-amber-600 dark:border-amber-800 dark:bg-amber-950/40">
                    <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                    {product.rating.toFixed(1)}
                  </span>
                  <span className="text-muted-foreground">
                    ({product.review_count.toLocaleString("en-IN")} reviews)
                  </span>
                </div>

                <ReviewSummarySection summary={getProductReviewSummary(product)} />

                <div className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                  <Truck className="h-4 w-4 shrink-0" />
                  <span>{product.eta ? `Get it in ${delivery}` : `Get it ${delivery}`}</span>
                </div>

                {product.ships_from ? (
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <MapPin className="h-4 w-4 shrink-0" />
                    <span>Ships from {product.ships_from}</span>
                  </div>
                ) : null}

                {product.price >= FREE_DELIVERY_MIN_RUPEES ? (
                  <p className="text-muted-foreground">Free delivery eligible</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Where to buy
                </p>
                <div className="space-y-2">
                  {offers.map((offer) => {
                    const url = merchantVisitUrl(offer);
                    const active = offer.id === product.id;
                    return (
                      <div
                        key={offer.id}
                        className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 ${
                          active ? "border-foreground/20 bg-[#fafafa]" : "border-[#e5e5e5]"
                        }`}
                      >
                        <button
                          type="button"
                          className="min-w-0 flex-1 text-left"
                          onClick={() => {
                            if (!active) onSelectRelated?.(offer);
                          }}
                        >
                          <p className="truncate text-sm font-medium">
                            {offer.merchant || offer.ships_from || "Store"}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatINR(offer.price)}
                            {offer.eta ? ` · ${offer.eta.replace(/^in\s+/i, "")}` : ""}
                            {offer.stock > 0 ? " · In stock" : " · Check stock"}
                          </p>
                          {!active ? (
                            <p className="mt-0.5 truncate text-[10px] text-muted-foreground">
                              {shortProductTitle(offer.name, 40)}
                            </p>
                          ) : null}
                        </button>
                        <Button asChild size="sm" variant={active ? "default" : "outline"} className="shrink-0 gap-1">
                          <a href={url} target="_blank" rel="noopener noreferrer">
                            Visit
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        </Button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {product.description ? (
                <div className="space-y-1">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    What to know
                  </p>
                  <p className="text-sm leading-6 text-muted-foreground">{product.description}</p>
                </div>
              ) : null}
            </div>
          </div>

          <DialogFooter className="mt-4 flex flex-row items-center justify-between gap-2 border-t pt-4 sm:justify-between">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {canLiveTryOn && (
                <Button
                  variant="secondary"
                  onClick={() => setLiveTryOnOpen(true)}
                  className="gap-1.5 border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 font-semibold"
                >
                  <Camera className="h-4 w-4 text-emerald-600" />
                  Live Try-On 📷
                </Button>
              )}

              <Button asChild variant="outline" className="gap-1.5">
                <a href={visitUrl} target="_blank" rel="noopener noreferrer">
                  Visit store
                  <ExternalLink className="h-4 w-4" />
                </a>
              </Button>

              {onChoose ? (
                <Button
                  variant={isChosen ? "secondary" : "default"}
                  onClick={() => {
                    onChoose(product);
                    onOpenChange(false);
                  }}
                  className="gap-1.5"
                >
                  {isChosen ? (
                    <>
                      <Check className="h-4 w-4 text-emerald-600" />
                      Currently Chosen
                    </>
                  ) : (
                    "Choose Product"
                  )}
                </Button>
              ) : null}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {canLiveTryOn && (
        <LiveOverlayTryOn
          product={product}
          open={liveTryOnOpen}
          onOpenChange={setLiveTryOnOpen}
        />
      )}
    </>
  );
}
