"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { Product } from "@/lib/catalog";
import {
  deliveryDateLabel,
  discountPercent,
  formatINR,
  FREE_DELIVERY_MIN_RUPEES,
} from "@/lib/india";
import { Check, Eye, Minus, Plus, Scale, ShoppingBag, Sparkles, X } from "lucide-react";
import { TryOnModal } from "@/components/product/TryOnModal";

export type ProductCardProps = {
  product: Product;
  isChosen?: boolean;
  isCompared?: boolean;
  suitsYou?: boolean;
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
  const fallbackSrc = "/product-fallback.svg";
  const [imageSrc, setImageSrc] = useState(product.image_url || fallbackSrc);
  const [tryOnOpen, setTryOnOpen] = useState(false);

  useEffect(() => {
    setImageSrc(product.image_url || fallbackSrc);
  }, [product.id, product.image_url]);

  const off = discountPercent(product.price, product.mrp);
  const delivery = product.eta
    ? product.eta.replace(/^in\s+/i, "")
    : deliveryDateLabel(product.delivery_days);

  return (
    <>
      <Card
        className={`w-[248px] shrink-0 overflow-hidden transition-all duration-200 ${
          isChosen
            ? "ring-2 ring-primary border-primary bg-primary/[0.03] shadow-md"
            : "hover:border-primary/50"
        }`}
      >
        {/* Product Image Header with Selected / Compared Banner & Try On Badge */}
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageSrc}
            alt={product.name}
            referrerPolicy="no-referrer"
            className="h-40 w-full bg-muted object-cover"
            onError={() => {
              if (imageSrc !== fallbackSrc) setImageSrc(fallbackSrc);
            }}
          />

          <button
            type="button"
            onClick={() => setTryOnOpen(true)}
            className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-indigo-600/90 hover:bg-indigo-600 text-white px-2 py-0.5 text-[10px] font-bold shadow backdrop-blur-sm transition-transform active:scale-95"
            title="Try On Me with AI"
          >
            <Sparkles className="h-3 w-3 fill-amber-300 text-amber-300" />
            Try On
          </button>

          {isChosen ? (
            <div className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-primary-foreground shadow">
              <Check className="h-3 w-3" />
              Selected
            </div>
          ) : isCompared ? (
            <div className="absolute top-2 right-2 flex items-center gap-1 rounded-full bg-secondary text-secondary-foreground border px-2 py-0.5 text-[10px] font-semibold shadow">
              <Scale className="h-3 w-3" />
              Compared
            </div>
          ) : null}
        </div>

        <CardHeader className="space-y-1 p-3">
          <CardTitle className="text-sm leading-snug line-clamp-1">
            {product.name}
          </CardTitle>
          {suitsYou ? (
            <p className="text-[11px] font-medium text-emerald-800 dark:text-emerald-400">Suits you</p>
          ) : null}
          {product.description ? (
            <p className="line-clamp-2 text-[11px] leading-4 text-muted-foreground">{product.description}</p>
          ) : null}
          {product.merchant ? (
            <p className="text-[11px] text-muted-foreground">{product.merchant}</p>
          ) : null}
          <CardDescription className="space-y-1 text-xs">
            <span className="flex flex-wrap items-baseline gap-1.5">
              <span className="text-base font-semibold text-foreground">
                {formatINR(product.price)}
              </span>
              {off > 0 ? (
                <>
                  <span className="text-muted-foreground line-through">
                    {formatINR(product.mrp)}
                  </span>
                  <span className="font-medium text-emerald-700">{off}% off</span>
                </>
              ) : null}
            </span>
            <span className="block text-[11px] text-muted-foreground">
              Inclusive of GST
            </span>
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-2.5 p-3 pt-0">
          <p className="text-[11px] text-foreground">
            <span className="font-medium text-emerald-800 dark:text-emerald-400">
              {product.eta ? `Get it in ${delivery}` : `Get it ${delivery}`}
            </span>
            <span className="text-muted-foreground">
              {" "}
              · Ships from {product.ships_from}
            </span>
          </p>
          <p className="text-[11px] text-muted-foreground">
            ★ {product.rating.toFixed(1)} ({product.review_count.toLocaleString("en-IN")})
          </p>
          <div className="flex flex-wrap gap-1">
            <Badge variant="secondary">{product.category}</Badge>
            {product.cod ? <Badge variant="outline">COD</Badge> : null}
            {product.price >= FREE_DELIVERY_MIN_RUPEES ? (
              <Badge variant="outline">Free delivery</Badge>
            ) : null}
            {product.stock <= 0 ? (
              <Badge variant="outline">Out of stock</Badge>
            ) : null}
          </div>

          {/* Action Controls Section */}
          <div className="pt-2 border-t mt-2">
            {isChosen ? (
              /* Swapped Section when Card is Chosen: Variant & Quantity Selector + Checkout Action */
              <div className="space-y-2.5 bg-background/80 rounded-md p-2 border border-primary/20">
                {/* Variants Selector (Color / Size) */}
                {product.variants && product.variants.length > 0 ? (
                  <div className="space-y-2">
                    {product.variants.map((v) => {
                      const selectedVal =
                        selectedVariants[v.type] || v.options[0] || "";
                      return (
                        <div key={v.type} className="space-y-1">
                          <div className="flex justify-between items-center text-[11px]">
                            <span className="font-semibold text-foreground capitalize">
                              {v.type}:
                            </span>
                            <span className="font-semibold text-primary">
                              {selectedVal}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {v.options.map((opt) => (
                              <Button
                                key={opt}
                                type="button"
                                variant={selectedVal === opt ? "default" : "outline"}
                                size="sm"
                                className="h-6 text-[10px] px-2 py-0 min-w-[28px]"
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

                {/* Quantity Stepper Selector */}
                <div className="flex items-center justify-between pt-1">
                  <span className="text-xs font-semibold text-foreground">
                    Quantity:
                  </span>
                  <div className="flex items-center gap-1.5 border rounded-md px-1 py-0.5 bg-background">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5 rounded p-0 text-muted-foreground hover:text-foreground"
                      onClick={() =>
                        onUpdateQuantity?.(Math.max(1, quantity - 1))
                      }
                      disabled={quantity <= 1}
                    >
                      <Minus className="h-3 w-3" />
                    </Button>
                    <span className="text-xs font-bold w-4 text-center">
                      {quantity}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-5 w-5 rounded p-0 text-muted-foreground hover:text-foreground"
                      onClick={() => onUpdateQuantity?.(quantity + 1)}
                      disabled={product.stock > 0 && quantity >= product.stock}
                    >
                      <Plus className="h-3 w-3" />
                    </Button>
                  </div>
                </div>

                {/* Prominent Checkout Action Button */}
                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  className="w-full h-8 text-xs font-bold gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white mt-1.5 shadow-sm"
                  onClick={onStartCheckout}
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  Checkout
                </Button>

                {/* Button to Unselect / Change */}
                {onDeselect ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="w-full h-6 text-[11px] text-muted-foreground hover:text-destructive gap-1 mt-0.5"
                    onClick={onDeselect}
                  >
                    <X className="h-3 w-3" />
                    Clear Selection
                  </Button>
                ) : null}
              </div>
            ) : (
              /* Default 3 Action Buttons: Compare, See detail, Choose */
              <div className="grid grid-cols-3 gap-1">
                <Button
                  type="button"
                  variant={isCompared ? "secondary" : "outline"}
                  size="sm"
                  className={`h-7 px-1 text-[11px] gap-1 truncate ${
                    isCompared ? "border-primary/50 text-primary font-semibold" : ""
                  }`}
                  onClick={onToggleCompare}
                  title={isCompared ? "Remove from compare" : "Add to compare"}
                >
                  <Scale className="h-3 w-3 shrink-0" />
                  <span>{isCompared ? "Compared" : "Compare"}</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 px-1 text-[11px] gap-1 truncate"
                  onClick={onSeeDetail}
                  title="See product details"
                >
                  <Eye className="h-3 w-3 shrink-0" />
                  <span>Detail</span>
                </Button>

                <Button
                  type="button"
                  variant="default"
                  size="sm"
                  className="h-7 px-1 text-[11px] gap-1 truncate font-semibold"
                  onClick={onChoose}
                  title="Choose product"
                >
                  <Check className="h-3 w-3 shrink-0" />
                  <span>Choose</span>
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <TryOnModal
        product={product}
        open={tryOnOpen}
        onOpenChange={setTryOnOpen}
      />
    </>
  );
}
