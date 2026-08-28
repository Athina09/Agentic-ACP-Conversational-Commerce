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
import { Camera, Check, Star, Truck, MapPin, Sparkles } from "lucide-react";
import { TryOnModal } from "@/components/product/TryOnModal";
import { LiveOverlayTryOn } from "@/components/tryon/LiveOverlayTryOn";
import { isTryOnSupportedCategory, isLiveTryOnSupportedCategory } from "@/lib/tryon/classify-category";

type ProductDetailModalProps = {
  product: Product | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  isChosen?: boolean;
  onChoose?: (product: Product) => void;
};

export function ProductDetailModal({
  product,
  open,
  onOpenChange,
  isChosen = false,
  onChoose,
}: ProductDetailModalProps) {
  const [tryOnOpen, setTryOnOpen] = useState(false);
  const [liveTryOnOpen, setLiveTryOnOpen] = useState(false);

  if (!product) return null;

  const off = discountPercent(product.price, product.mrp);
  const delivery = product.eta
    ? product.eta.replace(/^in\s+/i, "")
    : deliveryDateLabel(product.delivery_days);

  const canTryOn = isTryOnSupportedCategory(product.category, product.name);
  const canLiveTryOn = isLiveTryOnSupportedCategory(product.category, product.name);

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

          <div className="grid grid-cols-1 gap-6 md:grid-cols-2 mt-2">
            {/* Product Image */}
            <div className="relative aspect-square w-full overflow-hidden rounded-lg border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={product.image_url}
                alt={product.name}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              {off > 0 ? (
                <div className="absolute top-2 left-2 rounded-md bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">
                  {off}% OFF
                </div>
              ) : null}
            </div>

            {/* Product Info & Specs */}
            <div className="space-y-4">
              {/* Pricing */}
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

              {/* Rating & Delivery */}
              <div className="space-y-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="flex items-center gap-1 font-semibold text-amber-600 bg-amber-50 dark:bg-amber-950/40 px-2 py-0.5 rounded border border-amber-200 dark:border-amber-800">
                    <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                    {product.rating.toFixed(1)}
                  </span>
                  <span className="text-muted-foreground">
                    ({product.review_count.toLocaleString("en-IN")} reviews)
                  </span>
                </div>

                <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                  <Truck className="h-4 w-4 shrink-0" />
                  <span>{product.eta ? `Get it in ${delivery}` : `Get it ${delivery}`}</span>
                </div>

                <div className="flex items-center gap-1.5 text-muted-foreground">
                  <MapPin className="h-4 w-4 shrink-0" />
                  <span>Ships from {product.ships_from}</span>
                </div>
              </div>

              {/* Badges */}
              <div className="flex flex-wrap gap-1.5 pt-1">
                {product.cod ? <Badge variant="outline">COD Available</Badge> : null}
                {product.price >= FREE_DELIVERY_MIN_RUPEES ? (
                  <Badge variant="outline">Free Delivery</Badge>
                ) : null}
                {product.stock > 0 ? (
                  <Badge variant="secondary" className="bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
                    In Stock ({product.stock} units)
                  </Badge>
                ) : (
                  <Badge variant="destructive">Out of stock</Badge>
                )}
              </div>

              {/* Description */}
              <div className="space-y-1 border-t pt-3">
                <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                  Description
                </h4>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {product.description}
                </p>
              </div>

              {/* Occasion Tags */}
              {product.occasion_tags && product.occasion_tags.length > 0 ? (
                <div className="space-y-1">
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                    Occasion & Use
                  </h4>
                  <div className="flex flex-wrap gap-1">
                    {product.occasion_tags.map((tag) => (
                      <Badge key={tag} variant="outline" className="text-[10px] capitalize">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Variants summary */}
              {product.variants && product.variants.length > 0 ? (
                <div className="space-y-1 border-t pt-3">
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider">
                    Available Options
                  </h4>
                  {product.variants.map((v) => (
                    <div key={v.type} className="text-xs">
                      <span className="font-medium text-foreground capitalize">{v.type}: </span>
                      <span className="text-muted-foreground">{v.options.join(", ")}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <DialogFooter className="mt-4 border-t pt-4 flex flex-row items-center justify-between sm:justify-between gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <div className="flex items-center gap-2 flex-wrap justify-end">
              {canTryOn && (
                <Button
                  variant="secondary"
                  onClick={() => setTryOnOpen(true)}
                  className="gap-1.5 border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 font-semibold"
                >
                  <Sparkles className="h-4 w-4 fill-amber-400 text-amber-500" />
                  Try On Me
                </Button>
              )}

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

      {canTryOn && (
        <TryOnModal
          product={product}
          open={tryOnOpen}
          onOpenChange={setTryOnOpen}
        />
      )}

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

