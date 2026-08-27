"use client";

import * as React from "react";
import { Truck, ArrowLeft, MapPin, Lock } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DEFAULT_SHIPPING_ADDRESS } from "@/lib/domain/market";
import { loadRazorpayCheckout } from "@/lib/infrastructure/payments/razorpay-browser";
import { shortProductTitle } from "@/lib/domain/product-title";
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/domain/checkout/types";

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

export const DEFAULT_DELIVERY_ADDRESS = DEFAULT_SHIPPING_ADDRESS;


export interface CheckoutConfirmProps {
  session?: UcpCheckoutSession | null;
  paymentRequested?: boolean;
  onPaymentPromptHandled?: () => void;
  product?: CheckoutProductProps;
  pricing?: CheckoutPricingProps;
  merchantName?: string;
  deliveryEstimate?: string;
  selectedVariant?: string;
  onConfirm?: (payment?: RazorpayPaymentProof) => void | Promise<void>;
  onCancel?: () => void;
  isSubmitting?: boolean;
}

export function CheckoutConfirm({
  session,
  paymentRequested = false,
  onPaymentPromptHandled,
  product,
  pricing,
  merchantName = "ACP Partner Merchant",
  deliveryEstimate = "3–5 days",
  selectedVariant,
  onConfirm,
  onCancel,
  isSubmitting = false,
}: CheckoutConfirmProps) {
  const [payError, setPayError] = React.useState<string | null>(null);
  const [openingPay, setOpeningPay] = React.useState(false);
  const lineItem = session?.line_items?.[0];
  const taxObj = session?.totals?.find((t) => t.type === "tax");
  const shippingObj = session?.totals?.find((t) => t.type === "shipping");
  const totalObj = session?.totals?.find((t) => t.type === "total");

  const currency = session ? (session.currency === "INR" ? "₹" : session.currency) : (pricing?.currencySymbol || "₹");
  const tax = taxObj !== undefined ? taxObj.amount / 100 : undefined;
  const shipping = shippingObj !== undefined ? shippingObj.amount / 100 : undefined;
  const grandTotal = totalObj !== undefined ? totalObj.amount / 100 : undefined;

  const name = shortProductTitle(lineItem?.item?.title || product?.name || "Product");
  const imageUrl = lineItem?.item?.image_url || product?.imageUrl;
  const unitFromSession = lineItem?.totals.find((entry) => entry.type === "total")?.amount;
  const unitPrice =
    typeof unitFromSession === "number"
      ? unitFromSession / 100 / (lineItem?.quantity || 1)
      : undefined;
  const quantity = lineItem?.quantity ?? 1;
  const variantText = selectedVariant || product?.selectedVariant;
  const eta = (deliveryEstimate || "").replace(/^get it in\s+/i, "").trim() || "3–5 days";

  const busy = isSubmitting || openingPay;
  const payStartedFor = React.useRef<string | null>(null);

  async function handlePay() {
    setPayError(null);
    if (grandTotal == null) {
      setPayError("I'm checking the total with the merchant — I won't guess a number.");
      onPaymentPromptHandled?.();
      return;
    }
    const razorpay = session?.razorpay;
    if (!razorpay) {
      await onConfirm?.();
      onPaymentPromptHandled?.();
      return;
    }

    setOpeningPay(true);
    try {
      const RazorpayCtor = await loadRazorpayCheckout();
      const checkout = new RazorpayCtor({
        key: razorpay.keyId,
        amount: razorpay.amount,
        currency: razorpay.currency,
        name: razorpay.name,
        description: razorpay.description,
        image: razorpay.image,
        order_id: razorpay.orderId,
        notes: razorpay.notes,
        prefill: razorpay.prefill,
        theme: { color: "#059669" },
        remember_customer: false,
        modal: {
          ondismiss: () => {
            setOpeningPay(false);
            onPaymentPromptHandled?.();
          },
        },
        handler: async (response: RazorpayPaymentProof) => {
          try {
            await onConfirm?.(response);
          } finally {
            setOpeningPay(false);
            onPaymentPromptHandled?.();
          }
        },
      });
      checkout.on("payment.failed", (response: { error?: { description?: string } }) => {
        setPayError(response.error?.description || "Payment failed. Retry, or try a different method.");
        setOpeningPay(false);
        onPaymentPromptHandled?.();
      });
      checkout.open();
    } catch (error) {
      setPayError(error instanceof Error ? error.message : "Could not open Razorpay Checkout.");
      setOpeningPay(false);
      onPaymentPromptHandled?.();
    }
  }

  React.useEffect(() => {
    const key = session?.id;
    if (!paymentRequested || busy || !key) return;
    if (payStartedFor.current === key) return;
    payStartedFor.current = key;
    void handlePay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentRequested, session?.id]);

  return (
    <Card className="w-full rounded-2xl border border-[#e5e5e5] bg-white shadow-none">
      <CardHeader className="space-y-0 pb-3">
        <p className="text-xs text-muted-foreground">{merchantName}</p>
        <CardTitle className="text-base font-semibold tracking-tight">Checkout</CardTitle>
      </CardHeader>

      <CardContent className="space-y-3 pt-0 text-sm">
        {session?.line_items && session.line_items.length > 1 ? (
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {session.line_items.map((item) => {
              const itemTotal = item.totals.find((t) => t.type === "total")?.amount;
              return (
                <div key={item.id} className="flex items-center gap-2 text-xs border-b border-[#f0f0f0] pb-2 last:border-b-0 last:pb-0">
                  {item.item.image_url ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={item.item.image_url}
                      alt={item.item.title}
                      className="h-10 w-10 rounded-lg object-cover border border-[#e5e5e5] shrink-0 bg-[#f9f9f9]"
                    />
                  ) : (
                    <div className="h-10 w-10 rounded-lg bg-[#f4f4f4] shrink-0" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-foreground">{shortProductTitle(item.item.title)}</p>
                    <p className="text-[11px] text-muted-foreground">Qty {item.quantity}</p>
                  </div>
                  {itemTotal != null && (
                    <span className="font-semibold text-foreground">{currency}{(itemTotal / 100).toLocaleString("en-IN")}</span>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex items-start gap-3">
            {imageUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={imageUrl}
                alt={name}
                className="h-14 w-14 rounded-lg object-cover border border-[#e5e5e5] shrink-0 bg-[#f9f9f9]"
              />
            ) : (
              <div className="h-14 w-14 rounded-lg bg-[#f4f4f4] shrink-0" />
            )}
            <div className="min-w-0 flex-1">
              <h4 className="truncate text-sm font-medium text-foreground">{name}</h4>
              {variantText ? (
                <p className="truncate text-xs text-muted-foreground">{variantText}</p>
              ) : null}
              <p className="mt-1 text-xs text-muted-foreground">
                Qty {quantity}
                {unitPrice != null ? ` · ${currency}${unitPrice.toLocaleString("en-IN")}` : ""}
              </p>
            </div>
          </div>
        )}


        <div className="space-y-1 border-t border-[#ececec] pt-3 text-xs text-muted-foreground">
          {tax != null && tax > 0 ? (
            <div className="flex justify-between">
              <span>Tax</span>
              <span className="text-foreground">{currency}{tax.toLocaleString("en-IN")}</span>
            </div>
          ) : null}
          {shipping != null && shipping > 0 ? (
            <div className="flex justify-between">
              <span>Shipping</span>
              <span className="text-foreground">{currency}{shipping.toLocaleString("en-IN")}</span>
            </div>
          ) : null}
          <div className="flex justify-between pt-1 text-sm font-semibold text-foreground">
            <span>Total</span>
            <span>
              {grandTotal != null ? `${currency}${grandTotal.toLocaleString("en-IN")}` : "Checking…"}
            </span>
          </div>
        </div>

        <div className="space-y-1.5 text-xs text-muted-foreground">
          <p className="flex items-start gap-1.5">
            <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span className="text-foreground">{DEFAULT_DELIVERY_ADDRESS}</span>
          </p>
          <p className="flex items-center gap-1.5">
            <Truck className="h-3.5 w-3.5 shrink-0" />
            <span className="text-foreground">{eta}</span>
          </p>
        </div>

        {session && !session.razorpay ? (
          <p className="text-[11px] leading-snug text-amber-800">
            Payment is not configured. Add Razorpay keys in <code>.env.local</code>, then restart the server.
          </p>
        ) : null}
        {payError ? (
          <p className="text-[11px] leading-snug text-destructive">{payError}</p>
        ) : null}
      </CardContent>

      <CardFooter className="flex gap-2 pt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-10 flex-1 text-xs"
          onClick={onCancel}
          disabled={busy}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Button>
        <Button
          type="button"
          size="lg"
          className="h-10 flex-[2] bg-black text-sm font-medium text-white hover:bg-black/85"
          onClick={() => void handlePay()}
          disabled={busy}
        >
          <Lock className="h-3.5 w-3.5" />
          {isSubmitting
            ? "Paying…"
            : openingPay
              ? "Opening…"
              : grandTotal != null
                ? `Pay ${currency}${grandTotal.toLocaleString("en-IN")}`
                : "Pay"}
        </Button>
      </CardFooter>
    </Card>
  );
}
