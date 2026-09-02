"use client";

import { useEffect, useState, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { Product } from "@/lib/domain/product";
import { shortProductTitle } from "@/lib/domain/product-title";
import {
  deliveryDateLabel,
  discountPercent,
  formatINR,
  FREE_DELIVERY_MIN_RUPEES,
} from "@/lib/domain/market";
import { toFittingProduct } from "@/lib/fitting-room/fitting-product";
import { pinToFittingRack } from "@/lib/fitting-room/rack-pins";
import { isFittingRoomWearable } from "@/lib/fitting-room/wearable";
import { Camera, Check, Eye, ExternalLink, Minus, Plus, Scale, Shirt, ShoppingBag, Star, X } from "lucide-react";
import { LiveOverlayTryOn } from "@/components/tryon/LiveOverlayTryOn";
import { isLiveTryOnSupportedCategory } from "@/lib/tryon/classify-category";

export type ProductCardProps = {
  product: Product;
  isChosen?: boolean;
  isCompared?: boolean;
  suitsYou?: boolean;
  blurb?: string;
  selectedVariants?: Record<string, string>;
  quantity?: number;
  onChoose?: () => void;
  onSeeDetail?: () => void;
  onToggleCompare?: () => void;
  onUpdateVariant?: (type: string, value: string) => void;
  onUpdateQuantity?: (qty: number) => void;
  onDeselect?: () => void;
  onStartCheckout?: () => void;
};

export function ProductCard({
  product,
  isChosen = false,
  isCompared = false,
  suitsYou = false,
  blurb,
  selectedVariants = {},
  quantity = 1,
  onChoose,
  onSeeDetail,
  onToggleCompare,
  onUpdateVariant,
  onUpdateQuantity,
  onDeselect,
  onStartCheckout,
}: ProductCardProps) {
  const router = useRouter();
  const fallbackSrc = "/product-fallback.svg";
  const [imageSrc, setImageSrc] = useState(product.image_url || fallbackSrc);
  const [liveTryOnOpen, setLiveTryOnOpen] = useState(false);

  const canFit = isFittingRoomWearable(product.category, product.name);
  const canLiveTryOn = isLiveTryOnSupportedCategory(product.category, product.name);

  useEffect(() => {
    setImageSrc(product.image_url || fallbackSrc);
  }, [product.id, product.image_url]);

  function moveToFittingRoom(event: MouseEvent) {
    event.stopPropagation();
    const fitting = toFittingProduct(product);
    pinToFittingRack(fitting);
    void fetch("/api/product/remember", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product }),
    }).catch(() => undefined);
    router.push(`/fitting-room?product=${encodeURIComponent(product.id)}`);
  }

  const off = discountPercent(product.price, product.mrp);
  const delivery = product.eta
    ? product.eta.replace(/^in\s+/i, "")
    : deliveryDateLabel(product.delivery_days);

  return (
    <>
      <Card
        role={onSeeDetail ? "button" : undefined}
        tabIndex={onSeeDetail ? 0 : undefined}
        onClick={() => onSeeDetail?.()}
        onKeyDown={(event) => {
          if (!onSeeDetail) return;
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSeeDetail();
          }
        }}
        className={`w-[256px] min-w-[256px] shrink-0 cursor-pointer overflow-hidden rounded-2xl border border-[#e5e5e5] bg-white shadow-none ${
          isChosen
            ? "ring-1 ring-black/20"
            : isCompared
              ? "border-black/20"
              : "hover:border-[#d4d4d4]"
        }`}
      >
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageSrc}
            alt={product.name}
            referrerPolicy="no-referrer"
            className="h-44 w-full bg-muted object-cover"
            onError={() => {
              if (imageSrc !== fallbackSrc) setImageSrc(fallbackSrc);
            }}
          />

          {canLiveTryOn && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLiveTryOnOpen(true);
              }}
              className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-emerald-600/90 hover:bg-emerald-600 text-white px-2 py-0.5 text-[10px] font-bold shadow backdrop-blur-sm transition-transform active:scale-95 z-10"
              title="Real-Time Live Camera Try-On"
            >
              <Camera className="h-3 w-3" />
              Live Try-On 📷
            </button>
          )}

          {suitsYou ? (
            <div className={`absolute left-2 rounded-full bg-black px-2 py-0.5 text-[10px] font-medium text-white ${canLiveTryOn ? "top-8" : "top-2"}`}>
              Suits you
            </div>
          ) : null}
          {off > 0 ? (
            <div className="absolute bottom-2 left-2 rounded-full bg-foreground/90 px-2 py-0.5 text-[10px] font-semibold text-background">
              {off}% off
            </div>
          ) : null}
          {isChosen ? (
            <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full bg-black px-2 py-0.5 text-[10px] font-medium text-white">
              <Check className="h-3 w-3" />
              Selected
            </div>
          ) : isCompared ? (
            <div className="absolute right-2 top-2 flex items-center gap-1 rounded-full border bg-card px-2 py-0.5 text-[10px] font-semibold shadow-sm">
              <Scale className="h-3 w-3" />
              Compared
            </div>
          ) : null}
        </div>

        <CardContent className="space-y-2.5 p-3">
          {product.merchant ? (
            <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {product.merchant}
            </p>
          ) : null}
          {product.brand ? (
            <p className="text-[11px] text-muted-foreground">{product.brand}</p>
          ) : null}
          <h3 className="line-clamp-2 min-h-[40px] text-sm font-semibold leading-5">
            {shortProductTitle(product.name, 52)}
          </h3>
          {blurb ? (
            <p className="line-clamp-2 text-[11px] leading-4 text-muted-foreground">{blurb}</p>
          ) : null}
          <div className="flex items-baseline gap-1.5">
            <span className="ui-price text-lg">{formatINR(product.price)}</span>
            {off > 0 ? (
              <span className="text-xs text-muted-foreground line-through">{formatINR(product.mrp)}</span>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
            <span className="inline-flex items-center gap-0.5 font-medium text-amber-700">
              <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
              {product.rating.toFixed(1)}
            </span>
            <span className="font-medium text-foreground">
              {product.eta ? `Get it in ${delivery}` : `Get it ${delivery}`}
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            {product.source ? (
              <Badge variant="outline" className="rounded-full text-[10px] capitalize">
                {product.source}
              </Badge>
            ) : null}
            {product.cod ? <Badge variant="outline" className="rounded-full text-[10px]">COD</Badge> : null}
            {product.price >= FREE_DELIVERY_MIN_RUPEES ? (
              <Badge variant="outline" className="rounded-full text-[10px]">
                Free delivery
              </Badge>
            ) : null}
            {product.stock <= 0 ? (
              <Badge variant="outline" className="rounded-full text-[10px]">
                Out of stock
              </Badge>
            ) : (
              <Badge variant="outline" className="rounded-full text-[10px]">
                In stock
              </Badge>
            )}
          </div>

          <div className="border-t pt-2.5">
            {isChosen ? (
              <div
                className="space-y-2.5 rounded-xl bg-[#f4f4f4] p-2"
                onClick={(event) => event.stopPropagation()}
              >
                {product.variants && product.variants.length > 0 ? (
                  <div className="space-y-2">
                    {product.variants.map((v) => {
                      const selectedVal = selectedVariants[v.type] || v.options[0] || "";
                      return (
                        <div key={v.type} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold capitalize text-foreground">{v.type}</span>
                            <span className="font-semibold text-foreground">{selectedVal}</span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {v.options.map((opt) => (
                              <Button
                                key={opt}
                                type="button"
                                variant={selectedVal === opt ? "default" : "outline"}
                                size="sm"
                                className="h-6 min-w-[28px] px-2 py-0 text-[10px]"
                                onClick={() => onUpdateVariant?.(v.type, opt)}
                              >
                                {opt}
                              </Button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : null}

                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Quantity</span>
                  <div className="flex items-center gap-1.5 rounded-full border bg-background px-1 py-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5 rounded-full p-0 text-muted-foreground hover:text-foreground"
                      onClick={() => onUpdateQuantity?.(Math.max(1, quantity - 1))}
                      disabled={quantity <= 1}
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="w-4 text-center text-xs font-bold">{quantity}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5 rounded-full p-0 text-muted-foreground hover:text-foreground"
                      onClick={() => onUpdateQuantity?.(quantity + 1)}
                      disabled={product.stock > 0 && quantity >= product.stock}
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                  </div>
                </div>

                <Button
                  type="button"
                  size="sm"
                  className="mt-0.5 h-8 w-full gap-1.5 text-xs font-medium"
                  onClick={onStartCheckout}
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  Checkout
                </Button>
                {onDeselect ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 w-full gap-1 text-[11px] text-muted-foreground hover:text-destructive"
                    onClick={onDeselect}
                  >
                    <X className="h-3 w-3" />
                    Clear selection
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="space-y-1.5" onClick={(event) => event.stopPropagation()}>
                <Button
                  type="button"
                  size="sm"
                  className="h-8 w-full gap-1.5 text-xs font-medium"
                  onClick={onSeeDetail}
                  title="Open product details"
                >
                  <Eye className="h-3.5 w-3.5" />
                  Open
                </Button>
                {product.deeplink || product.productUrl ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 w-full gap-1.5 text-xs font-medium"
                    onClick={(event) => {
                      event.stopPropagation();
                      window.open(product.deeplink || product.productUrl, "_blank", "noopener,noreferrer");
                    }}
                    title="Open product listing"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Product link
                  </Button>
                ) : null}
                {canFit ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 w-full gap-1.5 text-xs font-medium"
                    onClick={moveToFittingRoom}
                    title="Add to Fitting Room rack"
                  >
                    <Shirt className="h-3.5 w-3.5" />
                    Move to fitting room
                  </Button>
                ) : null}
                <div className="grid grid-cols-2 gap-1.5">
                  <Button
                    type="button"
                    variant={isCompared ? "secondary" : "outline"}
                    size="sm"
                    className={`h-7 gap-1 rounded-full px-2 text-[11px] ${
                      isCompared ? "font-medium" : ""
                    }`}
                    onClick={(event) => {
                      event.stopPropagation();
                      onToggleCompare?.();
                    }}
                    title={isCompared ? "Remove from compare" : "Add to compare"}
                  >
                    <Scale className="h-3 w-3 shrink-0" />
                    {isCompared ? "Compared" : "Compare"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 rounded-full px-2 text-[11px]"
                    onClick={onChoose}
                    title="Choose product"
                  >
                    <Check className="h-3 w-3 shrink-0" />
                    Choose
                  </Button>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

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
