"use client";

import * as React from "react";
import { Truck, ArrowLeft, MapPin, Lock } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/ucp/types";
import { shortProductTitle } from "@/lib/product-title";

type RazorpayCheckout = {
  open: () => void;
  on: (event: string, handler: (response: { error?: { description?: string } }) => void) => void;
};

type RazorpayCtor = new (options: Record<string, unknown>) => RazorpayCheckout;

function loadRazorpayCheckout(): Promise<RazorpayCtor> {
  const existing = (window as Window & { Razorpay?: RazorpayCtor }).Razorpay;
  if (existing) return Promise.resolve(existing);

  return new Promise((resolve, reject) => {
    const src = "https://checkout.razorpay.com/v1/checkout.js";
    const ready = document.querySelector(`script[src="${src}"]`);
    const finish = () => {
      const ctor = (window as Window & { Razorpay?: RazorpayCtor }).Razorpay;
      if (ctor) resolve(ctor);
      else reject(new Error("Razorpay Checkout failed to load."));
    };
    if (ready) {
      ready.addEventListener("load", finish);
      ready.addEventListener("error", () => reject(new Error("Razorpay Checkout failed to load.")));
      return;
    }
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = finish;
    script.onerror = () => reject(new Error("Razorpay Checkout failed to load."));
    document.body.appendChild(script);
  });
}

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

export const DEFAULT_DELIVERY_ADDRESS = "44 A, Original Well Street, Sattur";


export interface CheckoutConfirmProps {
  session?: UcpCheckoutSession | null;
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
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const addressOk = React.useRef(false);
  // Extract values directly from session if provided (strictly zero client calculation/recalculation)
  const lineItem = session?.line_items?.[0];
  const subtotalObj = session?.totals?.find((t) => t.type === "subtotal");
  const taxObj = session?.totals?.find((t) => t.type === "tax");
  const shippingObj = session?.totals?.find((t) => t.type === "shipping");
  const totalObj = session?.totals?.find((t) => t.type === "total");

  // Minor units to currency units conversion when using UCP session (paise -> rupees)
  const currency = session ? (session.currency === "INR" ? "₹" : session.currency) : (pricing?.currencySymbol || "₹");
  const subtotal = subtotalObj !== undefined ? subtotalObj.amount / 100 : (pricing?.subtotal ?? 0);
  const tax = taxObj !== undefined ? taxObj.amount / 100 : (pricing?.tax ?? 0);
  const shipping = shippingObj !== undefined ? shippingObj.amount / 100 : (pricing?.shipping ?? 0);
  const grandTotal = totalObj !== undefined ? totalObj.amount / 100 : (pricing?.total ?? (subtotal + tax + shipping));

  const name = shortProductTitle(lineItem?.item?.title || product?.name || "Product");
  const imageUrl = lineItem?.item?.image_url || product?.imageUrl;
  const unitPrice = lineItem?.item?.price !== undefined ? lineItem.item.price / 100 : (product?.price ?? 0);
  const quantity = lineItem?.quantity ?? 1;
  const variantText = selectedVariant || product?.selectedVariant;
  const eta = (deliveryEstimate || "").replace(/^get it in\s+/i, "").trim() || "3–5 days";

  const busy = isSubmitting || openingPay;
  const openedOrder = React.useRef<string | null>(null);

  function askSameAddress() {
    setConfirmOpen(true);
  }

  function confirmSameAddress() {
    addressOk.current = true;
    setConfirmOpen(false);
    void handlePay();
  }

  function rejectAddress() {
    addressOk.current = false;
    setConfirmOpen(false);
    onCancel?.();
  }

  async function handlePay() {
    if (!addressOk.current) {
      askSameAddress();
      return;
    }
    setPayError(null);
    const razorpay = session?.razorpay;
    if (!razorpay) {
      await onConfirm?.();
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
          ondismiss: () => setOpeningPay(false),
        },
        handler: async (response: RazorpayPaymentProof) => {
          try {
            await onConfirm?.(response);
          } finally {
            setOpeningPay(false);
          }
        },
      });
      checkout.on("payment.failed", (response: { error?: { description?: string } }) => {
        setPayError(response.error?.description || "Payment failed. Try again.");
        setOpeningPay(false);
      });
      checkout.open();
    } catch (error) {
      setPayError(error instanceof Error ? error.message : "Could not open Razorpay Checkout.");
      setOpeningPay(false);
    }
  }

  React.useEffect(() => {
    const orderId = session?.razorpay?.orderId || session?.id;
    if (!orderId || openedOrder.current === orderId) return;
    openedOrder.current = orderId;
    addressOk.current = false;
    askSameAddress();
  }, [session?.id, session?.razorpay?.orderId]);

  return (
    <Card className="w-full rounded-2xl border border-[#e5e5e5] bg-white shadow-none">
      <CardHeader className="space-y-0 pb-3">
        <p className="text-xs text-muted-foreground">{merchantName}</p>
        <CardTitle className="text-base font-semibold tracking-tight">Checkout</CardTitle>
      </CardHeader>

      <CardContent className="space-y-3 pt-0 text-sm">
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
              Qty {quantity} · {currency}{unitPrice.toLocaleString("en-IN")}
            </p>
          </div>
        </div>

        <div className="space-y-1 border-t border-[#ececec] pt-3 text-xs text-muted-foreground">
          {tax > 0 ? (
            <div className="flex justify-between">
              <span>Tax</span>
              <span className="text-foreground">{currency}{tax.toLocaleString("en-IN")}</span>
            </div>
          ) : null}
          {shipping > 0 ? (
            <div className="flex justify-between">
              <span>Shipping</span>
              <span className="text-foreground">{currency}{shipping.toLocaleString("en-IN")}</span>
            </div>
          ) : null}
          <div className="flex justify-between pt-1 text-sm font-semibold text-foreground">
            <span>Total</span>
            <span>{currency}{grandTotal.toLocaleString("en-IN")}</span>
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
              : session?.razorpay
                ? `Pay ${currency}${grandTotal.toLocaleString("en-IN")}`
                : "Pay"}
        </Button>
      </CardFooter>

      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open && !addressOk.current) setConfirmOpen(false);
          else setConfirmOpen(open);
        }}
      >
        <DialogContent className="max-w-sm rounded-2xl border-[#e5e5e5] p-6 shadow-lg sm:rounded-2xl">
          <DialogHeader className="space-y-3 text-left">
            <DialogTitle className="text-lg">Same address?</DialogTitle>
            <DialogDescription className="text-sm leading-6 text-foreground">
              Deliver this order to
            </DialogDescription>
          </DialogHeader>
          <div className="rounded-xl bg-[#f4f4f4] px-4 py-3 text-sm leading-6 text-foreground">
            {DEFAULT_DELIVERY_ADDRESS}
          </div>
          <DialogFooter className="mt-2 flex-row gap-2 sm:justify-end">
            <Button type="button" variant="outline" className="flex-1 sm:flex-none" onClick={rejectAddress}>
              No
            </Button>
            <Button
              type="button"
              className="flex-1 bg-black text-white hover:bg-black/85 sm:flex-none"
              onClick={confirmSameAddress}
            >
              Yes, same address
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
