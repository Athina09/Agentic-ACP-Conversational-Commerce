"use client";

import * as React from "react";
import { Truck, ArrowLeft, MapPin, Lock, AlertTriangle } from "lucide-react";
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
  onUpdateSession?: (session: UcpCheckoutSession) => void;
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
  onUpdateSession,
  isSubmitting = false,
}: CheckoutConfirmProps) {
  const [payError, setPayError] = React.useState<string | null>(null);
  const [openingPay, setOpeningPay] = React.useState(false);
  const [switchingShipping, setSwitchingShipping] = React.useState(false);

  const budgetCheck = session?.budgetCheck;
  const isOverBudget = budgetCheck ? !budgetCheck.withinBudget : false;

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

  const busy = isSubmitting || openingPay || switchingShipping;
  const payStartedFor = React.useRef<string | null>(null);

  async function handleSwitchShipping() {
    if (!session?.id) return;
    setSwitchingShipping(true);
    try {
      const res = await fetch(`/api/ucp/checkout-sessions/${session.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shipping: {
            name: "Free Shipping",
            address: DEFAULT_DELIVERY_ADDRESS,
          },
        }),
      });
      if (res.ok) {
        const updated = await res.json();
        onUpdateSession?.(updated);
      }
    } catch (e) {
      console.error("Failed to switch shipping option", e);
    } finally {
      setSwitchingShipping(false);
    }
  }

  async function handlePay() {
    if (isOverBudget) return;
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
    if (!paymentRequested || busy || !key || isOverBudget) return;
    if (payStartedFor.current === key) return;
    payStartedFor.current = key;
    void handlePay();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paymentRequested, session?.id, isOverBudget]);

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

        {isOverBudget && budgetCheck ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs space-y-1.5 text-amber-900">
            <div className="flex items-center gap-1.5 font-semibold text-amber-950">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>Budget Limit Flagged</span>
            </div>
            <p className="leading-relaxed">
              Total is <span className="font-semibold">{currency}{budgetCheck.total.toLocaleString("en-IN")}</span> —{" "}
              <span className="font-semibold text-amber-800">{currency}{budgetCheck.overage.toLocaleString("en-IN")} over</span> your{" "}
              <span className="font-semibold">{currency}{budgetCheck.constraint.value.toLocaleString("en-IN")}</span> limit.
            </p>
            {budgetCheck.qualifiedShippingOption ? (
              <p className="text-[11px] text-amber-800 font-medium">
                Fix available: Switch to {budgetCheck.qualifiedShippingOption.name} ({currency}{budgetCheck.qualifiedShippingOption.shippingAmount}) to stay within limit.
              </p>
            ) : (
              <p className="text-[11px] text-amber-800">
                No shipping adjustment brings this under {currency}{budgetCheck.constraint.value.toLocaleString("en-IN")}. Raise limit or select another option.
              </p>
            )}
          </div>
        ) : null}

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

      <CardFooter className="flex flex-col gap-2 pt-3">
        {isOverBudget && budgetCheck ? (
          <div className="flex w-full flex-col gap-2">
            {budgetCheck.qualifiedShippingOption ? (
              <Button
                type="button"
                size="sm"
                className="w-full h-10 bg-amber-600 text-white font-medium hover:bg-amber-700 text-xs"
                onClick={() => void handleSwitchShipping()}
                disabled={busy}
              >
                Switch to {budgetCheck.qualifiedShippingOption.name} ({currency}0)
              </Button>
            ) : null}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full h-10 text-xs"
              onClick={onCancel}
              disabled={busy}
            >
              <ArrowLeft className="h-3.5 w-3.5 mr-1" />
              Return to candidate options
            </Button>
          </div>
        ) : (
          <div className="flex w-full gap-2">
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
          </div>
        )}
      </CardFooter>
    </Card>
  );
}
