"use client";

import Link from "next/link";
import type { FittingProduct } from "@/lib/fitting-room/products";
import { cn } from "@/lib/utils";

type Props = {
  products: FittingProduct[];
  selectedId: string | null;
};

export function ProductRail({ products, selectedId }: Props) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
      {products.map((product) => {
        const active = product.id === selectedId;
        return (
          <Link
            key={product.id}
            href={`/product/${encodeURIComponent(product.id)}`}
            className="fr-focus group block text-left"
          >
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
          </Link>
        );
      })}
    </div>
  );
}
