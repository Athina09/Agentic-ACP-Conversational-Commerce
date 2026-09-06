"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Shirt, Star, Store } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { shortProductTitle } from "@/lib/domain/product-title";
import { formatINR } from "@/lib/domain/market";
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

export function RankedProductCard({ ranked, rank }: { ranked: RankedProduct; rank: number }) {
  const router = useRouter();
  const { product } = ranked;
  const [imgSrc, setImgSrc] = useState(product.imageUrl || "/product-fallback.svg");
  const off =
    product.originalPrice && product.originalPrice > product.price
      ? Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)
      : 0;

  function tryOn() {
    pinToFittingRack(normalizedToFittingProduct(product));
    router.push(`/fitting-room?product=${encodeURIComponent(product.id)}`);
  }

  return (
    <Card className="flex w-[260px] min-w-[260px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-[#e5e5e5] bg-white shadow-none">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imgSrc}
          alt={product.title}
          referrerPolicy="no-referrer"
          className="h-40 w-full bg-muted object-cover"
          onError={() => imgSrc !== "/product-fallback.svg" && setImgSrc("/product-fallback.svg")}
        />
        <span className="absolute left-2 top-2 rounded-full bg-white/90 px-1.5 py-0.5 text-[10px] font-semibold text-foreground">
          #{rank}
        </span>
        {off > 0 ? (
          <span className="absolute bottom-2 left-2 rounded-full bg-foreground/90 px-2 py-0.5 text-[10px] font-semibold text-background">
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
                  "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold",
                  LABEL_STYLES[label] ?? "bg-muted text-foreground"
                )}
              >
                {label}
              </span>
            ))}
          </div>
        ) : null}

        <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          {product.merchant}
        </p>
        {product.brand ? <p className="text-[11px] text-muted-foreground">{product.brand}</p> : null}
        <h3 className="line-clamp-2 min-h-[38px] text-sm font-semibold leading-5">
          {shortProductTitle(product.title, 56)}
        </h3>

        <div className="flex items-baseline gap-1.5">
          <span className="text-lg font-semibold">{money(product.price, product.currency)}</span>
          {product.originalPrice && product.originalPrice > product.price ? (
            <span className="text-xs text-muted-foreground line-through">
              {money(product.originalPrice, product.currency)}
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
          {product.rating ? (
            <span className="inline-flex items-center gap-0.5 font-medium text-amber-700">
              <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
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

        <p className="text-[11px] leading-4 text-muted-foreground">{ranked.explanation}</p>

        {product.offers.length > 1 ? (
          <p className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
            <Store className="h-3 w-3" />
            {product.offers.length} stores · from {money(product.offers[0].price, product.currency)}
          </p>
        ) : null}

        <div className="mt-auto space-y-1.5 pt-1">
          {product.productUrl ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 w-full gap-1.5 text-xs"
              onClick={() => window.open(product.productUrl, "_blank", "noopener,noreferrer")}
            >
              <ExternalLink className="h-3.5 w-3.5" />
              View on {product.merchant}
            </Button>
          ) : null}
          {ranked.tryOnEligible ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 w-full gap-1.5 text-xs"
              onClick={tryOn}
            >
              <Shirt className="h-3.5 w-3.5" />
              Virtual Try-On
            </Button>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
