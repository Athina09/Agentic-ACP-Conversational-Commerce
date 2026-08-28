"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import type { FittingProduct } from "@/lib/fitting-room/products";
import { cn } from "@/lib/utils";

type Props = {
  products: FittingProduct[];
  selectedId: string | null;
  /** When set, tapping a card selects it for try-on instead of opening its product page. */
  onSelect?: (product: FittingProduct) => void;
};

export function ProductRail({ products, selectedId, onSelect }: Props) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
      {products.map((product) => {
        const active = product.id === selectedId;
        const card = (
          <>
            <div
              className={cn(
                "relative aspect-[3/4] overflow-hidden rounded-2xl bg-muted ring-1 transition-all",
                active
                  ? "ring-2 ring-foreground"
                  : "ring-black/[0.06] group-hover:ring-black/15"
              )}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={product.image}
                alt={product.name}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              />
              {active ? (
                <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-foreground text-background shadow-sm">
                  <Check className="h-3.5 w-3.5" />
                </span>
              ) : null}
            </div>
            <div className="mt-2.5 space-y-0.5 px-0.5">
              <p className="line-clamp-2 text-sm font-medium leading-snug tracking-tight group-hover:underline">
                {product.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {product.price}
                <span className="mx-1 text-black/20">·</span>
                {product.merchant || product.category}
              </p>
            </div>
          </>
        );

        if (onSelect) {
          return (
            <button
              key={product.id}
              type="button"
              onClick={() => onSelect(product)}
              aria-pressed={active}
              className="fr-focus group block w-full text-left"
            >
              {card}
            </button>
          );
        }

        return (
          <Link
            key={product.id}
            href={`/product/${encodeURIComponent(product.id)}`}
            className="fr-focus group block text-left"
          >
            {card}
          </Link>
        );
      })}
    </div>
  );
}
