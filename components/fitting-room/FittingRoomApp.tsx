"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Loader2, Search } from "lucide-react";
import { FittingRoom } from "@/components/fitting-room/FittingRoom";
import { ProductRail } from "@/components/fitting-room/ProductRail";
import type { FittingProduct } from "@/lib/fitting-room/products";
import { toFittingProduct } from "@/lib/fitting-room/fitting-product";
import { readRackPins } from "@/lib/fitting-room/rack-pins";
import { garmentSection } from "@/lib/fitting-room/garment-section";
import type { Product } from "@/lib/domain/product";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import "./fitting-room.css";

function addPin(pins: FittingProduct[], product: FittingProduct): FittingProduct[] {
  return [product, ...pins.filter((p) => p.id !== product.id)];
}

/** Group moved-in items into their own garment sections (Jackets, Sarees, …). */
function groupByCategory(items: FittingProduct[]): Array<[string, FittingProduct[]]> {
  const map = new Map<string, FittingProduct[]>();
  for (const it of items) {
    const label = garmentSection(it);
    const arr = map.get(label);
    if (arr) arr.push(it);
    else map.set(label, [it]);
  }
  return Array.from(map.entries());
}

const SUGGESTIONS = [
  "jackets",
  "sarees",
  "dresses",
  "costumes",
  "kurtis",
  "blazers",
  "lehenga",
  "shirts",
] as const;

type MerchantFilter = "all" | "Amazon" | "Flipkart";

export function FittingRoomApp() {
  const searchParams = useSearchParams();
  const productParam = searchParams.get("product");
  const [selected, setSelected] = useState<FittingProduct | null>(null);
  const [products, setProducts] = useState<FittingProduct[]>([]);
  const [pins, setPins] = useState<FittingProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [queryInput, setQueryInput] = useState("jackets");
  const [activeQuery, setActiveQuery] = useState("jackets");
  const [merchant, setMerchant] = useState<MerchantFilter>("all");

  useEffect(() => {
    setPins(readRackPins());
  }, []);

  useEffect(() => {
    let cancelled = false;
    const ac = new AbortController();

    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          q: activeQuery,
          merchant,
        });
        const res = await fetch(`/api/fitting-room/products?${params}`, {
          signal: ac.signal,
        });
        const json = (await res.json().catch(() => ({}))) as {
          products?: FittingProduct[];
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok) throw new Error(json.error || "Could not load products.");
        const rows = json.products ?? [];
        setProducts(rows);
        if (rows.length === 0) {
          setError(
            `No results for “${activeQuery}” on ${merchant === "all" ? "Amazon & Flipkart" : merchant}.`
          );
        }
      } catch (e) {
        if (cancelled) return;
        if (e instanceof DOMException && e.name === "AbortError") return;
        // Keep previous products on failure when we already had some
        setError(e instanceof Error ? e.message : "Could not load products.");
        setProducts((prev) => (prev.length ? prev : []));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [activeQuery, merchant]);

  useEffect(() => {
    if (!productParam) return;

    const fromPin = readRackPins().find((p) => p.id === productParam);
    if (fromPin) {
      setSelected(fromPin);
      setPins((prev) => addPin(prev, fromPin));
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/product/${encodeURIComponent(productParam)}`);
        const json = (await res.json().catch(() => ({}))) as { product?: Product };
        if (cancelled || !json.product) return;
        const fitting = toFittingProduct(json.product);
        setSelected(fitting);
        setPins((prev) => addPin(prev, fitting));
      } catch {
        /* ignore */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [productParam]);

  useEffect(() => {
    if (
      !productParam &&
      selected &&
      !products.some((p) => p.id === selected.id) &&
      !pins.some((p) => p.id === selected.id)
    ) {
      setSelected(null);
    }
  }, [products, pins, selected, productParam]);

  function submitSearch(next?: string) {
    const q = (next ?? queryInput).trim() || "jackets";
    setQueryInput(q);
    setActiveQuery(q);
  }

  const merchantLabel = merchant === "all" ? "Amazon & Flipkart" : merchant;
  const showInitialSpinner = loading && products.length === 0;
  const pinnedSections = useMemo(() => groupByCategory(pins), [pins]);

  return (
    <div className="fitting-room flex min-h-dvh flex-col bg-white text-foreground">
      <header className="sticky top-0 z-10 border-b border-black/[0.06] bg-white/90 backdrop-blur-md">
        <div className="flex h-12 items-center justify-between px-3 md:px-5">
          <div className="flex min-w-0 items-center gap-1.5">
            <Link
              href="/"
              className="fr-focus flex h-9 w-9 items-center justify-center rounded-lg text-foreground/70 transition-colors hover:bg-muted"
              aria-label="Back to chat"
            >
              <ArrowLeft className="h-5 w-5" />
            </Link>
            <div className="min-w-0 px-1">
              <h1 className="truncate text-sm font-medium tracking-tight">Fitting Room</h1>
              <p className="truncate text-[11px] text-muted-foreground">
                Amazon + Flipkart · try-on
              </p>
            </div>
          </div>
          <span className="hidden items-center gap-1.5 rounded-lg bg-muted px-2.5 py-1 text-[11px] text-muted-foreground sm:inline-flex">
            {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
            {loading ? "Updating…" : `${products.length} results`}
          </span>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(320px,420px)_minmax(0,1fr)] lg:gap-10 lg:py-10">
        <aside className="min-w-0 lg:sticky lg:top-16 lg:self-start">
          <FittingRoom selected={selected} />
        </aside>

        <section className="min-w-0">
          {pins.length > 0 ? (
            <div className="mb-8 space-y-5">
              <div>
                <h2 className="text-sm font-medium tracking-tight">Moved to Fitting Room</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Tap a piece to try it on
                </p>
              </div>
              {pinnedSections.length > 1 ? (
                pinnedSections.map(([label, items]) => (
                  <div key={label} className="space-y-2.5">
                    <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                      {label}
                    </h3>
                    <ProductRail
                      products={items}
                      selectedId={selected?.id ?? null}
                      onSelect={setSelected}
                    />
                  </div>
                ))
              ) : (
                <ProductRail
                  products={pins}
                  selectedId={selected?.id ?? null}
                  onSelect={setSelected}
                />
              )}
            </div>
          ) : null}

          <div className="mb-4 space-y-3">
            <div>
              <h2 className="text-sm font-medium tracking-tight">The rack</h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Tap a piece to try it on
              </p>
            </div>

            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                submitSearch();
              }}
            >
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder="Search jackets, sarees, dresses…"
                  className="h-11 w-full rounded-xl border border-black/[0.08] bg-[#f7f7f8] pl-10 pr-3 text-sm outline-none transition focus:border-foreground/30 focus:bg-white"
                  aria-label="Search products"
                />
              </div>
              <Button type="submit" className="h-11 shrink-0 rounded-xl px-4" disabled={loading}>
                Search
              </Button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((chip) => {
                const active = activeQuery.toLowerCase() === chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => submitSearch(chip)}
                    className={cn(
                      "rounded-lg px-2.5 py-1 text-xs capitalize transition-colors",
                      active
                        ? "bg-foreground text-background"
                        : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                    )}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(["all", "Amazon", "Flipkart"] as const).map((m) => {
                const active = merchant === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMerchant(m)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs transition-colors",
                      active
                        ? "border-foreground bg-foreground text-background"
                        : "border-black/[0.08] text-muted-foreground hover:border-black/20 hover:text-foreground"
                    )}
                  >
                    {m === "all" ? "Amazon + Flipkart" : m}
                  </button>
                );
              })}
            </div>
          </div>

          {showInitialSpinner ? (
            <div className="flex items-center gap-2 rounded-2xl border border-black/[0.06] bg-[#f7f7f8] px-4 py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Searching {merchantLabel} for “{activeQuery}”…
            </div>
          ) : error && products.length === 0 ? (
            <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-6 text-sm text-red-700">
              {error}
            </div>
          ) : (
            <div className={cn(loading && "opacity-60 transition-opacity")}>
              <ProductRail
                products={products}
                selectedId={selected?.id ?? null}
                onSelect={setSelected}
              />
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-black/[0.06] px-4 py-5 text-center text-[11px] leading-relaxed text-muted-foreground sm:px-6">
        Photos are used only for the preview.
      </footer>
    </div>
  );
}
