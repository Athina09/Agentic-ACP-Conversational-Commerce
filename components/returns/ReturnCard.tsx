"use client";

import type { ReturnRequest } from "@/lib/returns/types";
import { formatINR } from "@/lib/domain/market";
import { shortProductTitle } from "@/lib/domain/product-title";
import { Button } from "@/components/ui/button";
import { ArrowLeftRight, CheckCircle2, PackageCheck, RefreshCw, RotateCcw, AlertTriangle } from "lucide-react";

export interface ReturnCardProps {
  request: ReturnRequest;
  onConfirmReturn?: (request: ReturnRequest) => void;
  isConfirming?: boolean;
}

export function ReturnCard({
  request,
  onConfirmReturn,
  isConfirming = false,
}: ReturnCardProps) {
  const confirmed = request.status === "completed" || request.status === "approved";
  const isExchange = request.type === "exchange";
  const isRejected = request.status === "rejected";

  function handleConfirm() {
    onConfirmReturn?.(request);
  }

  return (
    <div className="w-full max-w-md space-y-3 rounded-2xl border border-[#e5e5e5] bg-white p-4 shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#f0f0f0] pb-2.5">
        <div className="flex items-center gap-1.5">
          <span
            className={`flex h-6 w-6 items-center justify-center rounded-full ${
              isRejected
                ? "bg-destructive/10 text-destructive"
                : isExchange
                ? "bg-blue-50 text-blue-600"
                : "bg-emerald-50 text-emerald-600"
            }`}
          >
            {isRejected ? (
              <AlertTriangle className="h-3.5 w-3.5" />
            ) : isExchange ? (
              <RefreshCw className="h-3.5 w-3.5" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
          </span>
          <span className="text-xs font-bold uppercase tracking-wider text-foreground">
            {isRejected
              ? "Return Ineligible"
              : isExchange
              ? "Exchange Request"
              : "Return & Refund Request"}
          </span>
        </div>
        <span className="text-[11px] font-mono text-muted-foreground">
          #{request.orderId}
        </span>
      </div>

      {/* Item Details */}
      <div className="flex items-start gap-3">
        {request.itemImageUrl ? (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={request.itemImageUrl}
            alt={request.itemTitle}
            className="h-12 w-12 rounded-lg object-cover border border-[#e5e5e5] shrink-0 bg-[#f9f9f9]"
          />
        ) : (
          <div className="h-12 w-12 rounded-lg bg-[#f4f4f4] shrink-0 flex items-center justify-center text-muted-foreground">
            <PackageCheck className="h-5 w-5" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <h4 className="truncate text-sm font-medium text-foreground">
            {shortProductTitle(request.itemTitle)}
          </h4>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Reason: <span className="font-medium text-foreground">{request.reason}</span>
          </p>
          {isExchange && request.exchangeDetails?.desiredVariant ? (
            <p className="mt-0.5 text-xs font-medium text-blue-600 flex items-center gap-1">
              <ArrowLeftRight className="h-3 w-3" /> Replacement: {request.exchangeDetails.desiredVariant}
            </p>
          ) : null}
        </div>
        <div className="text-right">
          <span className="text-sm font-semibold text-foreground">
            {formatINR(request.price)}
          </span>
        </div>
      </div>

      {/* Rejection Alert or Instructions */}
      {isRejected ? (
        <div className="rounded-xl bg-destructive/10 border border-destructive/20 p-2.5 text-xs text-destructive">
          <p className="font-semibold">Request Rejected</p>
          <p className="mt-0.5">{request.rejectionReason || "This item is not eligible for return or exchange."}</p>
        </div>
      ) : (
        <div className="rounded-xl bg-[#f8f9fa] border border-[#e9ecef] p-2.5 text-xs text-foreground">
          <p className="font-semibold text-emerald-700 flex items-center gap-1">
            <CheckCircle2 className="h-3.5 w-3.5" /> Next Steps & Timeline
          </p>
          <p className="mt-1 text-muted-foreground leading-relaxed">
            {request.instructions}
          </p>
        </div>
      )}

      {/* Action Footer */}
      {!isRejected && (
        <div className="pt-1">
          {confirmed ? (
            <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-600 py-1 bg-emerald-50 rounded-xl">
              <CheckCircle2 className="h-4 w-4" /> Request Confirmed & Submitted
            </div>
          ) : !onConfirmReturn ? (
            <p className="text-center text-xs text-muted-foreground">Request saved locally · Awaiting seller confirmation</p>
          ) : (
            <Button
              type="button"
              onClick={handleConfirm}
              disabled={isConfirming}
              className="w-full h-9 rounded-xl bg-black text-xs font-semibold text-white hover:bg-black/85"
            >
              {isConfirming ? "Submitting..." : `Confirm ${isExchange ? "Exchange" : "Return"} Request`}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
