"use client";

import { useEffect, useState } from "react";
import { Check, Minus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Candidate } from "@/lib/domain/shopping/candidates";
import type { Product } from "@/lib/domain/product";
import { formatINR } from "@/lib/domain/market";
import { shortProductTitle } from "@/lib/domain/product-title";

type ProductCompareProps = {
  candidates: Candidate[];
  onChoose?: (product: Product) => void;
};

function CompareThumb({ src, alt }: { src: string; alt: string }) {
  const fallback = "/product-fallback.svg";
  const [imageSrc, setImageSrc] = useState(src || fallback);
  useEffect(() => {
    setImageSrc(src || fallback);
  }, [src]);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={imageSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      className="h-24 w-full rounded-xl bg-muted object-cover"
      onError={() => {
        if (imageSrc !== fallback) setImageSrc(fallback);
      }}
    />
  );
}

function pickRows(candidates: Candidate[]) {
  const usable = candidates.filter(
    (candidate) => (candidate.pros?.length || 0) + (candidate.cons?.length || 0) > 0 || candidate.suitsYou
  );
  const pool = usable.length > 0 ? usable : candidates;
  const hero = pool.find((row) => row.suitsYou) ?? pool[0];
  if (!hero) return [];
  const rest: Candidate[] = [];
  const seen = new Set([hero.product.id, hero.product.name.toLowerCase()]);
  for (const row of pool) {
    const name = row.product.name.toLowerCase();
    if (row.product.id === hero.product.id) continue;
    if (seen.has(name)) continue;
    seen.add(name);
    seen.add(row.product.id);
    rest.push(row);
    if (rest.length === 2) break;
  }
  if (rest.length < 2) {
    for (const row of pool) {
      if (rest.length === 2) break;
      if (row.product.id === hero.product.id) continue;
      if (rest.some((item) => item.product.id === row.product.id)) continue;
      rest.push(row);
    }
  }
  return [hero, ...rest].slice(0, 3);
}

export function ProductCompare({ candidates, onChoose }: ProductCompareProps) {
  const rows = pickRows(candidates);
  if (rows.length < 2) return null;

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="border-b border-border px-4 py-3">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Compare picks</p>
        <p className="mt-1 text-sm text-foreground">
          Pros and cons, side by side. Left is the one that actually suits you.
        </p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3">
        {rows.map((row, index) => (
          <div
            key={row.product.id}
            className={`flex min-w-0 flex-col border-border p-3 ${
              index > 0 ? "border-l" : ""
            } ${row.suitsYou ? "bg-muted/40" : ""}`}
          >
            <CompareThumb src={row.product.image_url} alt="" />
            {row.suitsYou ? (
              <p className="mt-2 text-[11px] font-medium text-muted-foreground">Suits you</p>
            ) : (
              <p className="mt-2 text-[11px] text-muted-foreground">Option {index + 1}</p>
            )}
            <p className="mt-1 line-clamp-2 min-h-[2.5rem] text-sm font-medium leading-snug">
              {shortProductTitle(row.product.name, 40)}
            </p>
            <p className="mt-1 text-sm font-semibold">{formatINR(row.product.price)}</p>
            {row.product.eta ? (
              <p className="text-xs text-muted-foreground">{row.product.eta}</p>
            ) : null}
            {row.suitWhy ? (
              <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground">{row.suitWhy}</p>
            ) : null}
            <div className="mt-3 flex-1 space-y-1.5">
              {(row.pros ?? []).slice(0, 3).map((pro) => (
                <p key={pro} className="flex gap-1.5 text-xs leading-5 text-foreground">
                  <Check className="mt-0.5 h-3 w-3 shrink-0" />
                  <span>{pro}</span>
                </p>
              ))}
              {(row.cons ?? []).slice(0, 2).map((con) => (
                <p key={con} className="flex gap-1.5 text-xs leading-5 text-muted-foreground">
                  <Minus className="mt-0.5 h-3 w-3 shrink-0" />
                  <span>{con}</span>
                </p>
              ))}
            </div>
            {onChoose ? (
              <Button
                type="button"
                size="sm"
                variant={row.suitsYou ? "default" : "outline"}
                className="mt-3 w-full rounded-full"
                onClick={() => onChoose(row.product)}
              >
                {row.suitsYou ? "Add this" : "Add"}
              </Button>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}
