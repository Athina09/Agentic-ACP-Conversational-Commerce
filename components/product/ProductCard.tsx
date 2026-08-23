"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Product } from "@/lib/catalog";
import { discountPercent, formatINR } from "@/lib/india";

type ProductCardProps = {
  product: Product;
  onChoose?: (product: Product) => void;
};

export function ProductCard({ product, onChoose }: ProductCardProps) {
  const fallbackSrc = "/product-fallback.svg";
  const [imageSrc, setImageSrc] = useState(product.image_url || fallbackSrc);
  const off = discountPercent(product.price, product.mrp);

  useEffect(() => {
    setImageSrc(product.image_url || fallbackSrc);
  }, [product.id, product.image_url]);

  return (
    <div className="w-[220px] shrink-0 overflow-hidden rounded-2xl border border-border bg-card">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageSrc}
        alt=""
        referrerPolicy="no-referrer"
        className="h-36 w-full bg-muted object-cover"
        onError={() => {
          if (imageSrc !== fallbackSrc) setImageSrc(fallbackSrc);
        }}
      />
      <div className="space-y-2 p-3">
        <p className="line-clamp-2 text-sm font-medium leading-snug">{product.name}</p>
        <p className="text-sm">
          <span className="font-semibold">{formatINR(product.price)}</span>
          {off > 0 ? (
            <span className="ml-1.5 text-xs text-muted-foreground line-through">
              {formatINR(product.mrp)}
            </span>
          ) : null}
        </p>
        {onChoose ? (
          <Button type="button" size="sm" className="w-full rounded-full" onClick={() => onChoose(product)}>
            Add
          </Button>
        ) : null}
      </div>
    </div>
  );
}
