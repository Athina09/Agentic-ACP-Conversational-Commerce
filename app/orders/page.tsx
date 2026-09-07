/* eslint-disable @next/next/no-img-element */
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  Package,
  RotateCcw,
  ShoppingBag,
  Truck,
  Wallet,
  X,
} from "lucide-react";
import type { InboxOrder, InboxOrderItem, OrderInboxResult } from "@/lib/orders/inbox";
import { Button } from "@/components/ui/button";

export default function OrdersInboxPage() {
  const [inbox, setInbox] = useState<OrderInboxResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Return Modal state
  const [selectedItem, setSelectedItem] = useState<{
    order: InboxOrder;
    item: InboxOrderItem;
  } | null>(null);
  const [returnType, setReturnType] = useState<"return" | "exchange">("return");
  const [reason, setReason] = useState("");
  const [desiredSize, setDesiredSize] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [returnSuccess, setReturnSuccess] = useState<string | null>(null);

  async function fetchInbox() {
    try {
      setLoading(true);
      setError(null);
      const res = await fetch("/api/orders/inbox");
      if (!res.ok) throw new Error("Could not load orders.");
      const data = (await res.json()) as OrderInboxResult;
      setInbox(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void fetchInbox();
  }, []);

  async function handleReturnSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedItem) return;

    setSubmitting(true);
    setError(null);
    setReturnSuccess(null);

    try {
      const res = await fetch("/api/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: selectedItem.order.id,
          itemId: selectedItem.item.id,
          type: returnType,
          reason: reason || (returnType === "exchange" ? "Size exchange" : "Item return"),
          exchangeDetails: returnType === "exchange" ? { desiredSize } : undefined,
        }),
      });

      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        instructions?: string;
        error?: string;
      };

      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to submit return request.");
      }

      setReturnSuccess(data.instructions || "Return request approved successfully!");
      await fetchInbox();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Return request failed.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[#f8f9fa] text-foreground">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-black/[0.06] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Back to chat"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div>
              <h1 className="text-base font-semibold tracking-tight">Universal Order Inbox</h1>
              <p className="text-[11px] text-muted-foreground">
                All your orders across Amazon, Flipkart, Myntra & QuickCommerce
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/bundles"
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Package className="h-3.5 w-3.5" />
              Bundles
            </Link>
            <Link
              href="/spend"
              className="inline-flex items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <Wallet className="h-3.5 w-3.5" />
              Spend
            </Link>
            {inbox?.summary && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                <Package className="h-3.5 w-3.5" />
                {inbox.summary.totalOrders} total orders
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        {loading && !inbox ? (
          <div className="flex h-64 flex-col items-center justify-center gap-3 text-muted-foreground">
            <Loader2 className="h-6 w-6 animate-spin text-foreground" />
            <p className="text-sm">Loading your universal orders inbox…</p>
          </div>
        ) : error && !inbox ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
            <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-red-600" />
            {error}
          </div>
        ) : (
          <div className="space-y-10">
            {/* 1. NEEDS ATTENTION SECTION (Visually Distinct Warning Styling) */}
            {inbox && inbox.needsAttention.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <div className="flex h-6 w-6 items-center justify-center rounded-md bg-amber-100 text-amber-700">
                    <AlertTriangle className="h-4 w-4" />
                  </div>
                  <h2 className="text-base font-semibold tracking-tight text-amber-900">
                    Needs Attention ({inbox.needsAttention.length})
                  </h2>
                </div>
                <div className="grid gap-4">
                  {inbox.needsAttention.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      variant="attention"
                      onStartReturn={(item) => {
                        setSelectedItem({ order, item });
                        setReturnSuccess(null);
                        setError(null);
                      }}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 2. ARRIVING SECTION */}
            {inbox && inbox.arriving.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <div className="flex h-6 w-6 items-center justify-center rounded-md bg-blue-100 text-blue-700">
                    <Truck className="h-4 w-4" />
                  </div>
                  <h2 className="text-base font-semibold tracking-tight">
                    Arriving Soon ({inbox.arriving.length})
                  </h2>
                </div>
                <div className="grid gap-4">
                  {inbox.arriving.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      variant="arriving"
                      onStartReturn={(item) => {
                        setSelectedItem({ order, item });
                        setReturnSuccess(null);
                        setError(null);
                      }}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 3. RETURNABLE SECTION */}
            {inbox && inbox.returnable.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <div className="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-100 text-emerald-700">
                    <RotateCcw className="h-4 w-4" />
                  </div>
                  <h2 className="text-base font-semibold tracking-tight">
                    Returnable & Exchange ({inbox.returnable.length})
                  </h2>
                </div>
                <div className="grid gap-4">
                  {inbox.returnable.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      variant="returnable"
                      onStartReturn={(item) => {
                        setSelectedItem({ order, item });
                        setReturnSuccess(null);
                        setError(null);
                      }}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* 4. CLOSED / COMPLETED SECTION */}
            {inbox && inbox.closed.length > 0 && (
              <section className="space-y-4">
                <div className="flex items-center gap-2">
                  <div className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-slate-600">
                    <CheckCircle2 className="h-4 w-4" />
                  </div>
                  <h2 className="text-base font-semibold tracking-tight text-muted-foreground">
                    Closed & Past Orders ({inbox.closed.length})
                  </h2>
                </div>
                <div className="grid gap-4 opacity-85">
                  {inbox.closed.map((order) => (
                    <OrderCard
                      key={order.id}
                      order={order}
                      variant="closed"
                      onStartReturn={(item) => {
                        setSelectedItem({ order, item });
                        setReturnSuccess(null);
                        setError(null);
                      }}
                    />
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* Return / Exchange Modal */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl border border-black/[0.08] bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-semibold tracking-tight">
                  Request Return or Exchange
                </h3>
                <p className="text-xs text-muted-foreground">
                  Order #{selectedItem.order.id} · Merchant: {selectedItem.item.merchant}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="rounded-lg p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {returnSuccess ? (
              <div className="my-6 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-800">
                  <CheckCircle2 className="h-5 w-5" />
                  Return Request Approved
                </div>
                <p className="text-xs leading-relaxed">{returnSuccess}</p>
                <Button
                  className="w-full rounded-xl bg-emerald-800 hover:bg-emerald-900"
                  onClick={() => setSelectedItem(null)}
                >
                  Done
                </Button>
              </div>
            ) : (
              <form onSubmit={handleReturnSubmit} className="mt-5 space-y-4">
                {/* Item Details */}
                <div className="flex items-center gap-3 rounded-xl border border-black/[0.06] bg-[#f7f7f8] p-3">
                  {selectedItem.item.imageUrl && (
                    <img
                      src={selectedItem.item.imageUrl}
                      alt={selectedItem.item.title}
                      className="h-12 w-12 rounded-lg object-cover"
                    />
                  )}
                  <div>
                    <h4 className="text-xs font-medium text-foreground">
                      {selectedItem.item.title}
                    </h4>
                    <p className="text-[11px] text-muted-foreground">
                      Qty: {selectedItem.item.quantity} · ₹{selectedItem.item.price}
                    </p>
                  </div>
                </div>

                {/* Return Type Selection */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Request Type</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setReturnType("return")}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                        returnType === "return"
                          ? "border-foreground bg-foreground text-background"
                          : "border-black/[0.08] bg-white text-foreground hover:bg-muted"
                      }`}
                    >
                      Full Refund Return
                    </button>
                    <button
                      type="button"
                      onClick={() => setReturnType("exchange")}
                      className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition-colors ${
                        returnType === "exchange"
                          ? "border-foreground bg-foreground text-background"
                          : "border-black/[0.08] bg-white text-foreground hover:bg-muted"
                      }`}
                    >
                      Size/Variant Exchange
                    </button>
                  </div>
                </div>

                {/* Size input for exchange */}
                {returnType === "exchange" && (
                  <div className="space-y-1.5">
                    <label className="text-xs font-medium text-foreground">
                      Desired Size or Color
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Size 42, Black, XL"
                      value={desiredSize}
                      onChange={(e) => setDesiredSize(e.target.value)}
                      required
                      className="h-10 w-full rounded-xl border border-black/[0.08] bg-[#f7f7f8] px-3 text-xs outline-none focus:border-foreground focus:bg-white"
                    />
                  </div>
                )}

                {/* Reason Input */}
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-foreground">Reason for Return</label>
                  <textarea
                    placeholder="e.g. Fit issue, wrong size, changed mind"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    rows={2}
                    className="w-full rounded-xl border border-black/[0.08] bg-[#f7f7f8] p-3 text-xs outline-none focus:border-foreground focus:bg-white"
                  />
                </div>

                {error && <p className="text-xs text-red-600">{error}</p>}

                <div className="flex gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="flex-1 rounded-xl"
                    onClick={() => setSelectedItem(null)}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" disabled={submitting} className="flex-1 rounded-xl">
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      "Submit Request"
                    )}
                  </Button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

interface OrderCardProps {
  order: InboxOrder;
  variant: "attention" | "arriving" | "returnable" | "closed";
  onStartReturn: (item: InboxOrderItem) => void;
}

function OrderCard({ order, variant, onStartReturn }: OrderCardProps) {
  const isAttention = variant === "attention";

  return (
    <div
      className={`rounded-2xl border bg-white p-5 transition-shadow hover:shadow-sm ${
        isAttention
          ? "border-amber-300 bg-amber-50/40 shadow-xs"
          : "border-black/[0.08]"
      }`}
    >
      {/* Header: Order ID, Merchant & Status */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/[0.06] pb-3">
        <div className="flex items-center gap-2">
          <span className="font-mono text-xs font-medium text-foreground">#{order.id}</span>
          <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {order.merchant}
          </span>
        </div>

        {/* Status Badges */}
        <div className="flex items-center gap-2">
          {isAttention ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
              <AlertTriangle className="h-3 w-3 text-amber-600" />
              {order.statusLabel}
            </span>
          ) : variant === "arriving" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800">
              <Truck className="h-3 w-3 text-blue-600" />
              {order.statusLabel}
            </span>
          ) : variant === "returnable" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
              <Clock className="h-3 w-3 text-emerald-600" />
              {order.statusLabel}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
              <CheckCircle2 className="h-3 w-3" />
              {order.statusLabel}
            </span>
          )}
        </div>
      </div>

      {/* Attention Warning Notice */}
      {order.attentionReason && (
        <div className="mt-3 flex items-start gap-2 rounded-xl bg-amber-100/70 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
          <span>{order.attentionReason}</span>
        </div>
      )}

      {/* Items List */}
      <div className="mt-4 space-y-3">
        {order.items.map((item) => (
          <div key={item.id} className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  className="h-12 w-12 rounded-xl object-cover border border-black/[0.06] bg-muted"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = "/product-fallback.svg";
                  }}
                />
              ) : (
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                  <ShoppingBag className="h-5 w-5" />
                </div>
              )}
              <div>
                <h4 className="text-xs font-medium text-foreground">{item.title}</h4>
                <p className="text-[11px] text-muted-foreground">
                  Qty: {item.quantity} · ₹{item.price}
                </p>

                {item.existingReturn ? (
                  <span className="mt-0.5 inline-block text-[11px] font-medium text-emerald-700">
                    ✓ Return requested ({item.existingReturn.type})
                  </span>
                ) : !item.eligibility.eligible && (
                  <span className="mt-0.5 inline-block text-[11px] text-muted-foreground">
                    {item.eligibility.reason}
                  </span>
                )}
              </div>
            </div>

            {/* Action Buttons for Returnable Items */}
            {item.eligibility.eligible && !item.existingReturn && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 rounded-lg px-3 text-xs font-medium"
                onClick={() => onStartReturn(item)}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
                Start return
              </Button>
            )}
          </div>
        ))}
      </div>

      {/* Footer Details */}
      <div className="mt-4 flex items-center justify-between border-t border-black/[0.04] pt-3 text-[11px] text-muted-foreground">
        <span>Total: ₹{order.totalAmountRupees}</span>
        <span>Est. Delivery: {order.deliveryEstimateDate}</span>
      </div>
    </div>
  );
}
