"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, Eye, Scale, Shirt, Star, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { shortProductTitle } from "@/lib/domain/product-title";
import { formatINR } from "@/lib/domain/market";
import { landedCost } from "@/lib/domain/product-conversation/landed-cost";
import { pinToFittingRack } from "@/lib/fitting-room/rack-pins";
import { normalizedToFittingProduct } from "@/lib/domain/product-conversation/tryon";
import type { RankedProduct } from "@/lib/domain/product-conversation/types";

const LABEL_STYLES: Record<string, string> = {
  "Best overall": "bg-foreground text-background",
  "Best value": "bg-emerald-600 text-white",
  "Best rated": "bg-amber-600 text-white",
  "Lowest price": "bg-sky-700 text-white",
  "Fastest delivery": "bg-violet-700 text-white",
  "Closest preference match": "bg-rose-700 text-white",
};

function money(amount: number, currency: string) {
  return currency === "INR" ? formatINR(amount) : `${currency} ${Math.round(amount)}`;
}

type RankedProductCardProps = {
  ranked: RankedProduct;
  rank: number;
  isChosen?: boolean;
  isCompared?: boolean;
  /** Show the all-in (base + tax + shipping) price as the headline figure. */
  showLandedCost?: boolean;
  onOpen?: () => void;
  onChoose?: () => void;
  onToggleCompare?: () => void;
};

export function RankedProductCard({
  ranked,
  rank,
  isChosen = false,
  isCompared = false,
  showLandedCost = false,
  onOpen,
  onChoose,
  onToggleCompare,
}: RankedProductCardProps) {
  const router = useRouter();
  const { product } = ranked;
  const isScrapeSource = product.source === "scrape";
  const [imgSrc, setImgSrc] = useState(product.imageUrl || "/product-fallback.svg");
  const off =
    product.originalPrice && product.originalPrice > product.price
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : 0;
  const landed = landedCost(product);
  const headline = showLandedCost ? landed.total : product.price;

  function tryOn() {
    pinToFittingRack(normalizedToFittingProduct(product));
    router.push(`/fitting-room?product=${encodeURIComponent(product.id)}`);
  }

  return (
    <Card
      className={cn(
        "flex w-[288px] min-w-[288px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border bg-white shadow-none",
        isChosen ? "border-foreground ring-1 ring-foreground/20" : isCompared ? "border-foreground/30" : "border-[#e5e5e5]"
      )}
    >
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imgSrc}
          alt={product.title}
          referrerPolicy="no-referrer"
          className="h-40 w-full bg-muted object-cover"
          onError={() => imgSrc !== "/product-fallback.svg" && setImgSrc("/product-fallback.svg")}
        />
        <span className="absolute left-2 top-2 rounded-full bg-white/90 px-1.5 py-0.5 text-[11px] font-semibold text-foreground">
          #{rank}
        </span>
        {isChosen ? (
          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-foreground px-2 py-0.5 text-[11px] font-semibold text-background">
            <Check className="h-3 w-3" />
            Chosen
          </span>
        ) : isCompared ? (
          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full border bg-white px-2 py-0.5 text-[11px] font-semibold text-foreground">
            <Scale className="h-3 w-3" />
            Comparing
          </span>
        ) : null}
        {off > 0 ? (
          <span className="absolute bottom-2 left-2 rounded-full bg-foreground/90 px-2 py-0.5 text-[11px] font-semibold text-background">
            {off}% off
          </span>
        ) : null}
      </div>

      <CardContent className="flex flex-1 flex-col gap-2 p-3">
        {ranked.labels.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {ranked.labels.map((label) => (
              <span
                key={label}
                className={cn(
                  "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
                  LABEL_STYLES[label] ?? "bg-muted text-foreground"
                )}
              >
                {label}
              </span>
            ))}
          </div>
        ) : null}

        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {product.merchant}
        </p>
        {product.brand ? <p className="text-xs text-muted-foreground">{product.brand}</p> : null}
        <h3 className="line-clamp-2 min-h-[44px] text-[15px] font-semibold leading-6">
          {shortProductTitle(product.title, 72)}
        </h3>

        <div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-xl font-semibold">{money(headline, product.currency)}</span>
            {product.originalPrice && product.originalPrice > product.price ? (
              <span className="text-sm text-muted-foreground line-through">
                {money(product.originalPrice, product.currency)}
              </span>
            ) : null}
          </div>
          {showLandedCost ? (
            <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">
              {money(landed.base, product.currency)} + {money(landed.tax, product.currency)} tax
              {landed.shipping > 0
                ? ` + ${money(landed.shipping, product.currency)} shipping`
                : " + free shipping"}
              {landed.discount > 0 ? ` − ${money(landed.discount, product.currency)} off` : ""}
              {landed.estimated ? " (est.)" : ""}
            </p>
          ) : (
            <p className="mt-0.5 text-[11px] leading-4 text-muted-foreground">
              list price · ~{money(landed.total, product.currency)} all-in
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {product.rating ? (
            <span className="inline-flex items-center gap-0.5 font-medium text-amber-700">
              <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
              {product.rating.toFixed(1)}
              {product.reviewCount ? (
                <span className="text-muted-foreground">
                  {" "}
                  ({Intl.NumberFormat("en-IN").format(product.reviewCount)})
                </span>
              ) : null}
            </span>
          ) : (
            <span>No rating yet</span>
          )}
          {product.deliveryInformation ? (
            <span className="font-medium text-foreground">{product.deliveryInformation}</span>
          ) : null}
        </div>

        <p className="text-xs leading-5 text-muted-foreground">{ranked.explanation}</p>

        {product.offers.length > 1 ? (
          <p className="inline-flex items-center gap-1 text-xs text-muted-foreground">
            <Store className="h-3.5 w-3.5" />
            {product.offers.length} stores · from {money(product.offers[0].price, product.currency)}
          </p>
        ) : null}

        <div className="mt-auto flex flex-col gap-1.5 pt-1">
          {/* Single, unambiguous primary action: decide (or, for a direct merchant
              listing with no checkout integration, go buy it there — never both,
              since that used to render two buttons that opened the same URL). */}
          {onChoose ? (
            <Button
              type="button"
              className={cn(
                "h-9 w-full gap-1.5 rounded-lg text-[13px] font-semibold shadow-sm transition-transform active:scale-[0.98]",
                isChosen && "bg-emerald-600 text-white hover:bg-emerald-600/90"
              )}
              onClick={onChoose}
              title={isScrapeSource ? "Open merchant product page" : isChosen ? "Already chosen" : "Choose this product"}
            >
              {isScrapeSource ? (
                <ExternalLink className="h-4 w-4" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              {isScrapeSource ? `View at ${product.merchant}` : isChosen ? "Chosen" : "Choose this"}
            </Button>
          ) : null}

          {/* Secondary actions: compact, same size and radius so the row reads as
              one group rather than a stack of differently-styled buttons. */}
          <div className="flex items-center gap-1.5">
            {onOpen ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8 shrink-0 rounded-lg"
                onClick={onOpen}
                title="Open product details"
              >
                <Eye className="h-4 w-4" />
              </Button>
            ) : null}
            {!isScrapeSource && product.productUrl ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8 shrink-0 rounded-lg"
                onClick={() => window.open(product.productUrl, "_blank", "noopener,noreferrer")}
                title={`View on ${product.merchant}`}
              >
                <ExternalLink className="h-4 w-4" />
              </Button>
            ) : null}
            {ranked.tryOnEligible ? (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8 shrink-0 rounded-lg"
                onClick={tryOn}
                title="Virtual Try-On"
              >
                <Shirt className="h-4 w-4" />
              </Button>
            ) : null}
            {onToggleCompare ? (
              <Button
                type="button"
                variant={isCompared ? "secondary" : "outline"}
                className="h-8 flex-1 gap-1.5 rounded-lg text-xs"
                onClick={onToggleCompare}
                title={isCompared ? "Remove from compare" : "Add to compare"}
              >
                <Scale className="h-3.5 w-3.5 shrink-0" />
                {isCompared ? "Comparing" : "Compare"}
              </Button>
            ) : null}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
