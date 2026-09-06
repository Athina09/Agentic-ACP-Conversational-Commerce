"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, MessageCircleQuestion, Search, ShoppingBag, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatINR } from "@/lib/domain/market";
import type { Product } from "@/lib/domain/product";
import { useGuidedCheckout } from "@/hooks/product-conversation/use-guided-checkout";
import { GuidedCheckoutDialog } from "@/components/product-conversation/GuidedCheckoutDialog";

export type AskContext = {
  summary?: string;
  scores?: Record<string, number>;
  foundation?: { name?: string; reasoning?: string } | null;
  jewelry?: { name?: string; reasoning?: string } | null;
  regions?: string[];
};

type Props = {
  /** Chips derived from the skin analysis / foundation shade; the shopper can also type their own. */
  suggestions: string[];
  /** The skin-analysis snapshot passed to Gemini for the "ask" box. */
  context: AskContext;
};

type ShopResult = { query: string; products: Product[]; sources: string[] };
type AskAnswer = { answer: string; searchQuery: string; shade: string | null };

export function CosmeticsShop({ suggestions, context }: Props) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<ShopResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ask, setAsk] = useState("");
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState<AskAnswer | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const checkout = useGuidedCheckout();
  const abortRef = useRef<AbortController | null>(null);

  const run = useCallback(async (raw: string) => {
    const q = raw.trim();
    if (!q) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/cosmetics-room/shop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
        signal: controller.signal,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || "Search failed.");
      setResult(json as ShopResult);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(e instanceof Error ? e.message : "Search failed.");
    } finally {
      setBusy(false);
    }
  }, []);

  const runAsk = useCallback(
    async (question: string) => {
      const q = question.trim();
      if (!q) return;
      setAsking(true);
      setAskError(null);
      try {
        const res = await fetch("/api/cosmetics-room/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ question: q, context }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || "Couldn't get an answer.");
        const a = json as AskAnswer;
        setAnswer(a);
        if (a.searchQuery) {
          setQuery(a.searchQuery);
          void run(a.searchQuery);
        }
      } catch (e) {
        setAskError(e instanceof Error ? e.message : "Couldn't get an answer.");
      } finally {
        setAsking(false);
      }
    },
    [context, run]
  );

  useEffect(() => () => abortRef.current?.abort(), []);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    void run(query);
  }

  function onAsk(e: FormEvent) {
    e.preventDefault();
    void runAsk(ask);
  }

  const empty = result && result.products.length === 0;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-medium tracking-tight">Ask &amp; shop</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Ask about shades, products, routine — the answer uses your scan; then shop it with checkout here
          </p>
        </div>
      </div>

      <form onSubmit={onAsk} className="flex gap-2">
        <div className="relative flex-1">
          <MessageCircleQuestion className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={ask}
            onChange={(e) => setAsk(e.target.value)}
            placeholder="e.g. what lipstick shade suits my undertone? is a colour corrector worth it?"
            className="h-9 w-full rounded-xl border border-black/10 bg-white pl-8 pr-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <Button type="submit" size="sm" variant="outline" className="h-9 rounded-xl" disabled={asking || !ask.trim()}>
          {asking ? <Loader2 className="h-4 w-4 animate-spin" /> : "Ask"}
        </Button>
      </form>

      {askError ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{askError}</p>
      ) : null}

      {answer ? (
        <div className="rounded-xl border border-black/[0.06] bg-[#f7f7f8] px-3 py-2.5 text-xs">
          <p className="leading-relaxed text-foreground">{answer.answer}</p>
          {answer.shade ? (
            <p className="mt-1 text-[11px] text-muted-foreground">
              Suggested shade: <span className="font-medium text-foreground">{answer.shade}</span>
            </p>
          ) : null}
          {answer.searchQuery ? (
            <button
              type="button"
              onClick={() => {
                setQuery(answer.searchQuery);
                void run(answer.searchQuery);
              }}
              className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-foreground px-2.5 py-1 text-[11px] font-medium text-background"
            >
              <ShoppingBag className="h-3 w-3" />
              Shop “{answer.searchQuery}”
            </button>
          ) : null}
        </div>
      ) : null}

      <form onSubmit={onSubmit} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. matte lipstick, colour corrector, hydrating serum"
            className="h-9 w-full rounded-xl border border-black/10 bg-white pl-8 pr-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
        </div>
        <Button type="submit" size="sm" className="h-9 rounded-xl" disabled={busy || !query.trim()}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Search"}
        </Button>
      </form>

      {suggestions.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              disabled={busy}
              onClick={() => {
                setQuery(s);
                void run(s);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-black/10 bg-white px-2.5 py-1 text-[11px] text-foreground hover:bg-muted disabled:opacity-50"
            >
              <Sparkles className="h-3 w-3 text-muted-foreground" />
              {s}
            </button>
          ))}
        </div>
      ) : null}

      {error ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      ) : null}

      {result && !empty ? (
        <>
          <p className="text-[11px] text-muted-foreground">
            {result.products.length} for “{result.query}”
            {result.sources.length ? ` · ${[...new Set(result.sources)].slice(0, 4).join(", ")}` : ""}
          </p>
          <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
            {result.products.map((p) => (
              <ShopCard key={p.id} product={p} onBuy={() => checkout.start(p)} />
            ))}
          </div>
        </>
      ) : null}

      {empty ? (
        <p className="rounded-xl border border-black/[0.06] bg-[#f7f7f8] px-3 py-2 text-xs text-muted-foreground">
          Nothing came back for “{result?.query}”. Try a simpler term (just “lipstick”, “sunscreen”).
        </p>
      ) : null}

      <GuidedCheckoutDialog checkout={checkout} />
    </div>
  );
}

function ShopCard({ product, onBuy }: { product: Product; onBuy: () => void }) {
  const [img, setImg] = useState(product.image_url || "/product-fallback.svg");
  const off =
    product.mrp > product.price ? Math.round(((product.mrp - product.price) / product.mrp) * 100) : 0;
  const url = product.productUrl || product.deeplink;

  return (
    <div className="flex w-[190px] min-w-[190px] shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-black/[0.06] bg-white">
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={img}
          alt={product.name}
          referrerPolicy="no-referrer"
          className="h-36 w-full bg-muted object-cover"
          onError={() => img !== "/product-fallback.svg" && setImg("/product-fallback.svg")}
        />
        {off > 0 ? (
          <span className="absolute bottom-1.5 left-1.5 rounded-full bg-foreground/90 px-1.5 py-0.5 text-[10px] font-semibold text-background">
            {off}% off
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-2.5">
        <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {product.merchant || product.ships_from}
        </p>
        {product.brand ? (
          <p className="truncate text-[10px] text-muted-foreground">{product.brand}</p>
        ) : null}
        <h4 className="line-clamp-2 min-h-[32px] text-xs font-semibold leading-4">{product.name}</h4>
        <div className="flex items-baseline gap-1">
          <span className="text-sm font-semibold">{formatINR(product.price)}</span>
          {off > 0 ? (
            <span className="text-[10px] text-muted-foreground line-through">{formatINR(product.mrp)}</span>
          ) : null}
        </div>
        <div className="mt-auto flex flex-col gap-1 pt-1">
          <Button type="button" size="sm" className="h-7 gap-1 text-[11px]" onClick={onBuy}>
            <ShoppingBag className="h-3 w-3" />
            Buy
          </Button>
          {url ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1 text-[11px]"
              onClick={() => window.open(url, "_blank", "noopener,noreferrer")}
            >
              <ExternalLink className="h-3 w-3" />
              View
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
