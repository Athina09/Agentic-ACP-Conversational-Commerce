"use client";

import * as React from "react";
import { ShieldCheck, Truck, RotateCcw, Building2, Lock } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export interface CheckoutProductProps {
  id: string;
  name: string;
  price: number;
  imageUrl?: string;
  category?: string;
  selectedVariant?: string;
}

export interface CheckoutPricingProps {
  subtotal: number;
  tax?: number;
  shipping?: number;
  total?: number;
  currencySymbol?: string;
}

export interface CheckoutConfirmProps {
  product: CheckoutProductProps;
  pricing: CheckoutPricingProps;
  merchantName?: string;
  deliveryEstimate?: string;
  returnPolicyNote?: string;
  onConfirm?: () => void;
  onCancel?: () => void;
  isSubmitting?: boolean;
}

export function CheckoutConfirm({
  product,
  pricing,
  merchantName = "Demo Merchant Co.",
  deliveryEstimate = "3–5 business days",
  returnPolicyNote = "Returns accepted within 14 days of delivery. Items must be in original condition with tags intact.",
  onConfirm,
  onCancel,
  isSubmitting = false,
}: CheckoutConfirmProps) {
  const currency = pricing.currencySymbol || "₹";
  const subtotal = pricing.subtotal;
  const tax = pricing.tax ?? Math.round(subtotal * 0.18);
  const shipping = pricing.shipping ?? 0;
  const grandTotal = pricing.total ?? subtotal + tax + shipping;

  return (
    <Card className="w-full max-w-lg mx-auto shadow-lg border-border">
      <CardHeader className="space-y-3 pb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 text-muted-foreground text-sm font-medium">
            <Building2 className="h-4 w-4 text-primary" />
            <span>{merchantName}</span>
          </div>
          <Badge variant="secondary" className="gap-1.5 font-normal text-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            ACP Verified Pricing
          </Badge>
        </div>

        <div>
          <CardTitle className="text-xl font-bold tracking-tight">
            Checkout Confirmation
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground mt-0.5">
            Review full transparent pricing and merchant terms before placing your order.
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="space-y-5 text-sm">
        {/* Product Details Section */}
        <div className="flex items-start gap-4 p-3.5 rounded-lg border bg-muted/30">
          {product.imageUrl ? (
            <img
              src={product.imageUrl}
              alt={product.name}
              className="h-16 w-16 rounded-md object-cover border shrink-0 bg-background"
            />
          ) : (
            <div className="h-16 w-16 rounded-md bg-muted flex items-center justify-center text-xs font-semibold text-muted-foreground shrink-0 border">
              No Image
            </div>
          )}

          <div className="flex-1 min-w-0">
            <h4 className="font-semibold text-foreground truncate">{product.name}</h4>
            {product.category && (
              <Badge variant="outline" className="mt-1 text-[11px] capitalize">
                {product.category}
              </Badge>
            )}
            {product.selectedVariant && (
              <p className="text-xs text-muted-foreground mt-1">
                Variant: <span className="font-medium text-foreground">{product.selectedVariant}</span>
              </p>
            )}
            <p className="text-xs font-medium text-muted-foreground mt-1">
              Unit Price: <span className="text-foreground">{currency}{product.price.toLocaleString()}</span>
            </p>
          </div>
        </div>

        {/* Cost Breakdown */}
        <div className="space-y-2 border-t pt-4">
          <div className="flex justify-between text-muted-foreground text-xs">
            <span>Subtotal</span>
            <span className="font-medium text-foreground">{currency}{subtotal.toLocaleString()}</span>
          </div>

          <div className="flex justify-between text-muted-foreground text-xs">
            <span>Estimated Tax (GST 18%)</span>
            <span className="font-medium text-foreground">{currency}{tax.toLocaleString()}</span>
          </div>

          <div className="flex justify-between text-muted-foreground text-xs">
            <span>Shipping & Handling</span>
            <span className="font-medium text-foreground">
              {shipping === 0 ? (
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">FREE</span>
              ) : (
                `${currency}${shipping.toLocaleString()}`
              )}
            </span>
          </div>

          <div className="flex justify-between text-base font-bold text-foreground border-t pt-2 mt-2">
            <span>Total</span>
            <span className="text-primary">{currency}{grandTotal.toLocaleString()}</span>
          </div>
        </div>

        {/* Merchant Terms & Delivery */}
        <div className="space-y-2.5 text-xs text-muted-foreground bg-muted/20 p-3 rounded-md border">
          <div className="flex items-center gap-2">
            <Truck className="h-4 w-4 text-primary shrink-0" />
            <span>
              Estimated Delivery: <strong className="text-foreground">{deliveryEstimate}</strong>
            </span>
          </div>

          <div className="flex items-start gap-2">
            <RotateCcw className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <span>{returnPolicyNote}</span>
          </div>
        </div>
      </CardContent>

      <CardFooter className="flex flex-col sm:flex-row gap-2.5 pt-2 border-t mt-2">
        <Button
          variant="outline"
          className="w-full sm:w-1/2"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button
          className="w-full sm:w-1/2 gap-2"
          onClick={onConfirm}
          disabled={isSubmitting}
        >
          <Lock className="h-3.5 w-3.5" />
          {isSubmitting ? "Processing..." : "Confirm & pay"}
        </Button>
      </CardFooter>
    </Card>
  );
}
