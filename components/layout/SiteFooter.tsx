import { FREE_DELIVERY_MIN_RUPEES, formatINR } from "@/lib/domain/market";

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-border bg-muted/40">
      <div className="mx-auto flex max-w-4xl flex-col gap-1 px-4 py-4 text-[11px] text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <p>
          Chat the shop, pick a card, pay with UPI or COD. Free delivery above{" "}
          {formatINR(FREE_DELIVERY_MIN_RUPEES)}.
        </p>
        <p>Ships across India · Easy returns · Prices include GST</p>
      </div>
    </footer>
  );
}
