"use client";

import * as React from "react";
import { useState } from "react";
import { CheckoutConfirm } from "@/components/CheckoutConfirm";

export default function CheckoutPreviewPage() {
  const [status, setStatus] = useState<"idle" | "confirmed" | "cancelled">("idle");

  const mockProduct = {
    id: "p-rain-jacket",
    name: "Packable Waterproof Rain Jacket",
    price: 1899,
    imageUrl: "https://picsum.photos/seed/p-rain-jacket/400/400",
    category: "outerwear",
    selectedVariant: "Forest Green / Size M",
  };

  const mockPricing = {
    subtotal: 1899,
    tax: 342,
    shipping: 150,
    total: 2391,
    currencySymbol: "₹",
  };

  const handleConfirm = () => {
    setStatus("confirmed");
  };

  const handleCancel = () => {
    setStatus("cancelled");
  };

  return (
    <main className="min-h-screen bg-muted/40 p-4 sm:p-8 flex flex-col items-center justify-center space-y-6">
      <div className="text-center max-w-lg space-y-1.5">
        <div className="inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold bg-background shadow-sm text-muted-foreground">
          ACP Dev Preview
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          Checkout Confirmation Standalone Demo
        </h1>
        <p className="text-xs text-muted-foreground">
          This preview page demonstrates the isolated Checkout Confirmation panel with full pricing transparency, merchant terms, and callback triggers.
        </p>
      </div>

      {status === "confirmed" && (
        <div className="w-full max-w-lg p-4 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm text-center">
          <strong>Order Confirmed!</strong> Callback <code>onConfirm</code> was triggered.
          <button
            onClick={() => setStatus("idle")}
            className="block mx-auto mt-2 text-xs underline font-medium"
          >
            Reset Preview
          </button>
        </div>
      )}

      {status === "cancelled" && (
        <div className="w-full max-w-lg p-4 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-sm text-center">
          <strong>Checkout Cancelled.</strong> Callback <code>onCancel</code> was triggered.
          <button
            onClick={() => setStatus("idle")}
            className="block mx-auto mt-2 text-xs underline font-medium"
          >
            Reset Preview
          </button>
        </div>
      )}

      <CheckoutConfirm
        product={mockProduct}
        pricing={mockPricing}
        merchantName="ACP Demo Merchant Co."
        deliveryEstimate="3–4 business days"
        returnPolicyNote="Full refund available within 14 days of delivery. Merchant standard terms apply."
        onConfirm={handleConfirm}
        onCancel={handleCancel}
      />
    </main>
  );
}
