"use client";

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
import { Check, Star, X, Scale } from "lucide-react";

type ProductCompareModalProps = {
  products: Product[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedProductId?: string | null;
  onChoose?: (product: Product) => void;
  onRemoveCompare?: (productId: string) => void;
  onClearAll?: () => void;
};

export function ProductCompareModal({
  products,
  open,
  onOpenChange,
  selectedProductId,
  onChoose,
  onRemoveCompare,
  onClearAll,
}: ProductCompareModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex max-h-[90vh] max-w-4xl flex-col gap-3 overflow-hidden p-5 sm:rounded-xl"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader className="shrink-0 space-y-1 text-left border-b pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Scale className="h-5 w-5 text-primary" />
              <DialogTitle className="text-xl font-bold">
                Compare Products ({products.length})
              </DialogTitle>
            </div>
            {onClearAll && products.length > 0 ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-xs text-muted-foreground hover:text-destructive"
                onClick={() => {
                  onClearAll();
                  onOpenChange(false);
                }}
              >
                Clear all comparison
              </Button>
            ) : null}
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            {products.length === 0
              ? "Tap Compare on a product card to add it here."
              : products.length === 1
                ? "Add one more product to compare them side by side."
                : "Side-by-side comparison of pricing, specs, delivery estimates, and merchant terms."}
          </DialogDescription>
        </DialogHeader>

        {products.length === 0 ? (
          <p className="mt-6 text-sm text-muted-foreground">
            Nothing to compare yet. Keep the listings visible and tap Compare on up to 3 items.
          </p>
        ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full min-w-[500px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b">
                <th className="w-32 p-2 font-medium text-muted-foreground bg-muted/30">
                  Feature
                </th>
                {products.map((prod) => {
                  const isChosen = selectedProductId === prod.id;
                  return (
                    <th
                      key={prod.id}
                      className={`p-3 align-top min-w-[180px] ${
                        isChosen
                          ? "bg-primary/5 border-x-2 border-t-2 border-primary"
                          : ""
                      }`}
                    >
                      <div className="space-y-1.5">
                        <div className="flex justify-between items-start gap-1">
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {prod.category}
                          </Badge>
                          {onRemoveCompare ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-5 w-5 text-muted-foreground hover:text-destructive"
                              onClick={() => onRemoveCompare(prod.id)}
                            >
                              <X className="h-3.5 w-3.5" />
                              <span className="sr-only">Remove from comparison</span>
                            </Button>
                          ) : null}
                        </div>
                        <div className="flex gap-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={prod.image_url}
                            alt={prod.name}
                            referrerPolicy="no-referrer"
                            className="h-14 w-14 shrink-0 rounded border bg-muted object-cover"
                          />
                          <div className="min-w-0">
                            <h4 className="font-semibold text-sm text-foreground line-clamp-2">
                              {prod.name}
                            </h4>
                            {prod.merchant ? (
                              <p className="text-[11px] text-muted-foreground">
                                {prod.merchant}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y">
              {/* Row 1: Price & Discount */}
              <tr>
                <td className="p-2 font-medium text-muted-foreground bg-muted/30">
                  Price
                </td>
                {products.map((prod) => {
                  const off = discountPercent(prod.price, prod.mrp);
                  const isChosen = selectedProductId === prod.id;
                  return (
                    <td
                      key={prod.id}
                      className={`p-3 align-top ${
                        isChosen ? "bg-primary/5 border-x-2 border-primary" : ""
                      }`}
                    >
                      <div className="font-bold text-sm text-foreground">
                        {formatINR(prod.price)}
                      </div>
                      {off > 0 ? (
                        <div className="flex items-center gap-1 text-[11px]">
                          <span className="line-through text-muted-foreground">
                            {formatINR(prod.mrp)}
                          </span>
                          <span className="font-semibold text-emerald-700">
                            {off}% off
                          </span>
                        </div>
                      ) : null}
                    </td>
                  );
                })}
              </tr>

              {/* Row 2: Rating & Reviews */}
              <tr>
                <td className="p-2 font-medium text-muted-foreground bg-muted/30">
                  Rating
                </td>
                {products.map((prod) => {
                  const isChosen = selectedProductId === prod.id;
                  return (
                    <td
                      key={prod.id}
                      className={`p-3 align-top ${
                        isChosen ? "bg-primary/5 border-x-2 border-primary" : ""
                      }`}
                    >
                      <div className="flex items-center gap-1 font-semibold text-amber-600">
                        <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                        {prod.rating.toFixed(1)}
                        <span className="text-muted-foreground font-normal text-[11px]">
                          ({prod.review_count})
                        </span>
                      </div>
                    </td>
                  );
                })}
              </tr>

              {/* Row 3: Delivery & Shipping */}
              <tr>
                <td className="p-2 font-medium text-muted-foreground bg-muted/30">
                  Delivery
                </td>
                {products.map((prod) => {
                  const delivery = prod.eta
                    ? prod.eta.replace(/^in\s+/i, "")
                    : deliveryDateLabel(prod.delivery_days);
                  const isChosen = selectedProductId === prod.id;
                  return (
                    <td
                      key={prod.id}
                      className={`p-3 align-top space-y-0.5 ${
                        isChosen ? "bg-primary/5 border-x-2 border-primary" : ""
                      }`}
                    >
                      <div className="font-semibold text-emerald-700">
                        {prod.eta ? `Get it in ${delivery}` : `Get it ${delivery}`}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        From {prod.ships_from}
                      </div>
                    </td>
                  );
                })}
              </tr>

              {/* Row 4: COD & Free Delivery */}
              <tr>
                <td className="p-2 font-medium text-muted-foreground bg-muted/30">
                  Services
                </td>
                {products.map((prod) => {
                  const isChosen = selectedProductId === prod.id;
                  return (
                    <td
                      key={prod.id}
                      className={`p-3 align-top ${
                        isChosen ? "bg-primary/5 border-x-2 border-primary" : ""
                      }`}
                    >
                      <div className="flex flex-wrap gap-1">
                        {prod.cod ? <Badge variant="outline">COD</Badge> : null}
                        {prod.price >= FREE_DELIVERY_MIN_RUPEES ? (
                          <Badge variant="outline">Free Delivery</Badge>
                        ) : null}
                      </div>
                    </td>
                  );
                })}
              </tr>

              {/* Row 5: Variants */}
              <tr>
                <td className="p-2 font-medium text-muted-foreground bg-muted/30">
                  Variants
                </td>
                {products.map((prod) => {
                  const isChosen = selectedProductId === prod.id;
                  return (
                    <td
                      key={prod.id}
                      className={`p-3 align-top ${
                        isChosen ? "bg-primary/5 border-x-2 border-primary" : ""
                      }`}
                    >
                      {prod.variants && prod.variants.length > 0 ? (
                        <div className="space-y-1">
                          {prod.variants.map((v) => (
                            <div key={v.type} className="text-[11px]">
                              <span className="font-semibold capitalize">{v.type}: </span>
                              {v.options.join(", ")}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-muted-foreground italic">Standard</span>
                      )}
                    </td>
                  );
                })}
              </tr>

              {/* Row 6: Description */}
              <tr>
                <td className="p-2 font-medium text-muted-foreground bg-muted/30">
                  Summary
                </td>
                {products.map((prod) => {
                  const isChosen = selectedProductId === prod.id;
                  return (
                    <td
                      key={prod.id}
                      className={`p-3 align-top text-muted-foreground text-[11px] leading-snug ${
                        isChosen ? "bg-primary/5 border-x-2 border-primary" : ""
                      }`}
                    >
                      <p className="line-clamp-3">{prod.description}</p>
                    </td>
                  );
                })}
              </tr>

              {/* Row 7: Action */}
              <tr>
                <td className="p-2 font-medium text-muted-foreground bg-muted/30">
                  Action
                </td>
                {products.map((prod) => {
                  const isChosen = selectedProductId === prod.id;
                  return (
                    <td
                      key={prod.id}
                      className={`p-3 align-top ${
                        isChosen
                          ? "bg-primary/5 border-x-2 border-b-2 border-primary"
                          : ""
                      }`}
                    >
                      {onChoose ? (
                        <Button
                          size="sm"
                          variant={isChosen ? "secondary" : "default"}
                          className="w-full text-xs gap-1"
                          onClick={() => {
                            onChoose(prod);
                            onOpenChange(false);
                          }}
                        >
                          {isChosen ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-600" />
                              Chosen
                            </>
                          ) : (
                            "Choose"
                          )}
                        </Button>
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
        )}

        <DialogFooter className="mt-1 shrink-0 border-t pt-3">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close Comparison
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
