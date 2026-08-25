import { DEFAULT_CITY, DEFAULT_PIN, STORE_NAME } from "@/lib/domain/market";

export function SiteHeader() {
  return (
    <header className="bg-[#131921] text-white">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3">
        <div>
          <p className="text-lg font-semibold tracking-tight">{STORE_NAME}</p>
          <p className="text-[11px] text-white/70">
            Conversational shop · ACP discover · UCP checkout
          </p>
        </div>
        <div className="text-right text-xs">
          <p className="text-white/60">Deliver to</p>
          <p className="font-medium">
            {DEFAULT_CITY} {DEFAULT_PIN}
          </p>
        </div>
      </div>
      <div className="bg-[#232f3e] text-[11px] text-white/90">
        <div className="mx-auto flex max-w-4xl flex-wrap gap-x-4 gap-y-1 px-4 py-1.5">
          <span>UPI</span>
          <span>Cash on Delivery</span>
          <span>7-day returns</span>
          <span>GST invoice</span>
          <span>Pan-India shipping</span>
        </div>
      </div>
    </header>
  );
}
