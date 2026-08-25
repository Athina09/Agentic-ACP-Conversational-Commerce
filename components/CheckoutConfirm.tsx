"use client";

import * as React from "react";
import { ShieldCheck, Truck, RotateCcw, Building2, Lock, CreditCard, ArrowLeft } from "lucide-react";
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
import type { RazorpayPaymentProof, UcpCheckoutSession } from "@/lib/ucp/types";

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

export interface CheckoutConfirmProps {
  session?: UcpCheckoutSession | null;
  product?: CheckoutProductProps;
  pricing?: CheckoutPricingProps;
  merchantName?: string;
  deliveryEstimate?: string;
  returnPolicyNote?: string;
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
  deliveryEstimate = "3–5 business days",
  returnPolicyNote = "Returns accepted within 14 days of delivery. Items must be in original condition.",
  selectedVariant,
  onConfirm,
  onCancel,
  isSubmitting = false,
}: CheckoutConfirmProps) {
  const [payError, setPayError] = React.useState<string | null>(null);
  const [openingPay, setOpeningPay] = React.useState(false);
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

  const name = lineItem?.item?.title || product?.name || "Product";
  const imageUrl = lineItem?.item?.image_url || product?.imageUrl;
  const unitPrice = lineItem?.item?.price !== undefined ? lineItem.item.price / 100 : (product?.price ?? 0);
  const quantity = lineItem?.quantity ?? 1;
  const variantText = selectedVariant || product?.selectedVariant;

  // Extract payment handler instruments from session object
  const rawHandlers = session?.ucp?.payment_handlers;
  const firstHandler = rawHandlers ? Object.values(rawHandlers)[0]?.[0] as { available_instruments?: { type: string }[] } | undefined : undefined;
  const instruments = firstHandler?.available_instruments;
  const paymentMethodLabel = session?.razorpay
    ? "UPI / Card / Netbanking"
    : instruments && Array.isArray(instruments) && instruments.length > 0
      ? instruments.map((inst) => inst.type.toUpperCase()).join(" / ")
      : "UPI / Card / COD";

  const busy = isSubmitting || openingPay;
  const openedOrder = React.useRef<string | null>(null);

  async function handlePay() {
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
    const orderId = session?.razorpay?.orderId;
    if (!orderId || openedOrder.current === orderId) return;
    openedOrder.current = orderId;
    void handlePay();
    // Open Razorpay as soon as a test order exists (Choose / buy).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.razorpay?.orderId]);

  // Merchant terms from session links
  const termsLink = session?.links?.find((l) => l.type === "terms_of_service")?.url;
  const termsText = termsLink
    ? `${returnPolicyNote} (Terms: ${termsLink})`
    : returnPolicyNote;

  return (
    <Card className="w-full shadow-lg border-2 border-primary/20 bg-card/95 backdrop-blur">
      <CardHeader className="space-y-2 pb-3 border-b">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2 text-muted-foreground text-xs font-medium">
            <Building2 className="h-4 w-4 text-primary" />
            <span>{merchantName}</span>
          </div>
          <Badge variant="secondary" className="gap-1 font-normal text-[11px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            {session ? `Session ${session.id.slice(0, 12)}` : "Verified Merchant"}
          </Badge>
        </div>

        <div>
          <CardTitle className="text-lg font-bold tracking-tight text-foreground flex items-center justify-between">
            <span>Checkout Confirmation</span>
            <span className="text-xs font-normal text-muted-foreground bg-muted px-2 py-0.5 rounded">
              Inline Order Panel
            </span>
          </CardTitle>
          <CardDescription className="text-xs text-muted-foreground">
            Paying {merchantName} with UPI or card. Prices include GST.
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="space-y-4 pt-3 text-xs">
        {/* Item Summary */}
        <div className="flex items-start gap-3 p-3 rounded-lg border bg-muted/40">
          {imageUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={imageUrl}
              alt={name}
              className="h-16 w-16 rounded-md object-cover border shrink-0 bg-background"
            />
          ) : (
            <div className="h-16 w-16 rounded-md bg-muted flex items-center justify-center text-[10px] font-semibold text-muted-foreground shrink-0 border">
              No Image
            </div>
          )}

          <div className="flex-1 min-w-0 space-y-1">
            <h4 className="font-bold text-sm text-foreground truncate">{name}</h4>
            {variantText && (
              <p className="text-xs text-muted-foreground">
                Variant: <span className="font-semibold text-foreground">{variantText}</span>
              </p>
            )}
            <div className="flex items-center justify-between text-xs pt-0.5">
              <span className="text-muted-foreground">
                Qty: <strong className="text-foreground">{quantity}</strong> × {currency}{unitPrice.toLocaleString("en-IN")}
              </span>
              <span className="font-bold text-foreground">
                {currency}{(unitPrice * quantity).toLocaleString("en-IN")}
              </span>
            </div>
          </div>
        </div>

        {/* Cost Breakdown — pulled directly from session.totals */}
        <div className="space-y-1.5 border-t pt-3">
          <div className="flex justify-between text-muted-foreground">
            <span>Subtotal</span>
            <span className="font-medium text-foreground">{currency}{subtotal.toLocaleString("en-IN")}</span>
          </div>

          <div className="flex justify-between text-muted-foreground">
            <span>GST / Tax</span>
            <span className="font-medium text-foreground">{currency}{tax.toLocaleString("en-IN")}</span>
          </div>

          <div className="flex justify-between text-muted-foreground">
            <span>Shipping</span>
            <span className="font-medium text-foreground">
              {shipping === 0 ? (
                <span className="text-emerald-600 dark:text-emerald-400 font-bold">FREE</span>
              ) : (
                `${currency}${shipping.toLocaleString("en-IN")}`
              )}
            </span>
          </div>

          <div className="flex justify-between text-sm font-extrabold text-foreground border-t pt-2 mt-1">
            <span>Total Payable</span>
            <span className="text-primary text-base">{currency}{grandTotal.toLocaleString("en-IN")}</span>
          </div>
        </div>

        {/* Delivery, Payment & Terms */}
        <div className="space-y-2 text-xs text-muted-foreground bg-muted/30 p-3 rounded-lg border">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Truck className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>Delivery:</span>
            </div>
            <strong className="text-foreground">{deliveryEstimate}</strong>
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <CreditCard className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>Payment Method:</span>
            </div>
            <strong className="text-foreground font-semibold">{paymentMethodLabel}</strong>
          </div>

          <div className="flex items-start gap-1.5 border-t pt-2 mt-1">
            <RotateCcw className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
            <span className="text-[11px] leading-tight">{termsText}</span>
          </div>
        </div>

        {session && !session.razorpay ? (
          <p className="text-[11px] leading-snug text-amber-800 dark:text-amber-300">
            Payment is not configured. Add Razorpay keys in <code>.env.local</code>, then restart the server.
          </p>
        ) : null}
        {payError ? (
          <p className="text-[11px] leading-snug text-destructive">{payError}</p>
        ) : null}
      </CardContent>

      <CardFooter className="flex flex-col sm:flex-row gap-2 pt-3 border-t bg-muted/20 rounded-b-xl">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full sm:w-1/3 gap-1 h-10 text-xs"
          onClick={onCancel}
          disabled={busy}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Button>

        <Button
          type="button"
          size="lg"
          className="w-full sm:w-2/3 gap-2 h-11 text-sm font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20 active:scale-[0.99] transition-transform"
          onClick={() => void handlePay()}
          disabled={busy}
        >
          <Lock className="h-4 w-4" />
          {isSubmitting
            ? "Processing Payment..."
            : openingPay
              ? "Opening Razorpay..."
              : session?.razorpay
                ? "Pay with Razorpay"
                : "Confirm and pay"}
        </Button>
      </CardFooter>
    </Card>
  );
}
