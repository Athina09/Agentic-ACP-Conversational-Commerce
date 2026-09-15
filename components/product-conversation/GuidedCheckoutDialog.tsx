"use client";

import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CheckoutConfirm } from "@/components/checkout/CheckoutConfirm";
import { formatINR } from "@/lib/domain/market";
import type { useGuidedCheckout } from "@/hooks/product-conversation/use-guided-checkout";

type Props = { checkout: ReturnType<typeof useGuidedCheckout> };

export function GuidedCheckoutDialog({ checkout }: Props) {
  const { stage, session, product, error, confirm, close, setSession } = checkout;
  const open = stage !== "idle";

  const totalPaise = session?.totals?.find((t) => t.type === "total")?.amount;
  const orderTotal = typeof totalPaise === "number" ? totalPaise / 100 : product?.price ?? 0;

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? close() : undefined)}>
      <DialogContent className="max-w-md gap-0 p-0 sm:rounded-2xl max-h-[90dvh] overflow-y-auto">
        {stage === "loading" ? (
          <div className="flex flex-col items-center gap-3 p-10 text-sm text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin" />
            Setting up checkout…
          </div>
        ) : null}

        {stage === "error" ? (
          <div className="space-y-3 p-6">
            <DialogHeader>
              <DialogTitle className="text-base">Checkout unavailable</DialogTitle>
            </DialogHeader>
            <p className="text-sm text-muted-foreground">{error ?? "Something went wrong."}</p>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={close}>
                Close
              </Button>
              {product ? (
                <Button size="sm" onClick={() => checkout.start(product)}>
                  Try again
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}

        {(stage === "confirm" || stage === "paying") && session ? (
          <div className="p-4">
            {error ? (
              <p className="mb-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>
            ) : null}
            <CheckoutConfirm
              session={session}
              merchantName={product?.merchant ?? "ACP Partner Merchant"}
              deliveryEstimate={product?.eta}
              isSubmitting={stage === "paying"}
              onConfirm={confirm}
              onCancel={close}
              onUpdateSession={setSession}
            />
          </div>
        ) : null}

        {stage === "done" ? (
          <div className="space-y-3 p-8 text-center">
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
            <div>
              <p className="text-base font-semibold text-foreground">Order placed</p>
              <p className="text-sm text-muted-foreground">
                {product ? `${product.name} · ` : ""}
                {formatINR(orderTotal)} paid
                {session?.id ? ` · #${session.id.slice(-8)}` : ""}
              </p>
            </div>
            <Button size="sm" className="w-full" onClick={close}>
              Done
            </Button>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
