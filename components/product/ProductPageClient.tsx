"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Camera, ExternalLink, Loader2, Shirt, Star, Truck, MapPin } from "lucide-react";
import type { Product } from "@/lib/domain/product";
import {
  deliveryDateLabel,
  discountPercent,
  formatINR,
  FREE_DELIVERY_MIN_RUPEES,
} from "@/lib/domain/market";
import { merchantVisitUrl } from "@/lib/domain/shopping/merchant-link";
import { toFittingProduct } from "@/lib/fitting-room/fitting-product";
import { pinToFittingRack } from "@/lib/fitting-room/rack-pins";
import { isFittingRoomWearable } from "@/lib/fitting-room/wearable";
import { isLiveTryOnSupportedCategory } from "@/lib/tryon/classify-category";
import { LiveOverlayTryOn } from "@/components/tryon/LiveOverlayTryOn";
import { ReviewSummarySection } from "@/components/product/ReviewSummarySection";
import { getProductReviewSummary } from "@/lib/reviews/summarize-reviews";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export function ProductPageClient() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [product, setProduct] = useState<Product | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [liveTryOnOpen, setLiveTryOnOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const id = decodeURIComponent(params.id || "");
    if (!id) {
      setError("Missing product.");
      setLoading(false);
      return;
    }

    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/product/${encodeURIComponent(id)}`);
        const json = (await res.json()) as { product?: Product; error?: string };
        if (!res.ok) throw new Error(json.error || "Product not found.");
        if (!cancelled) setProduct(json.product ?? null);
      } catch (e) {
        if (!cancelled) {
          setProduct(null);
          setError(e instanceof Error ? e.message : "Could not load product.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [params.id]);

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-white text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-sm text-red-600">{error || "Product not found."}</p>
        <Button asChild variant="outline">
          <Link href="/fitting-room">Back to Fitting Room</Link>
        </Button>
      </div>
    );
  }

  const off = discountPercent(product.price, product.mrp);
  const delivery = product.eta
    ? product.eta.replace(/^in\s+/i, "")
    : deliveryDateLabel(product.delivery_days);
  const visitUrl = merchantVisitUrl(product);
  const canFit = isFittingRoomWearable(product.category, product.name);

  const canLiveTryOn = isLiveTryOnSupportedCategory(product.category, product.name);

  function moveToFittingRoom() {
    if (!product) return;
    pinToFittingRack(toFittingProduct(product));
    void fetch("/api/product/remember", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product }),
    }).catch(() => undefined);
    router.push(`/fitting-room?product=${encodeURIComponent(product.id)}`);
  }

  return (
    <div className="min-h-dvh bg-white text-foreground">
      <header className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b border-black/[0.06] bg-white/90 px-3 backdrop-blur-md md:px-5">
        <Link
          href="/fitting-room"
          className="flex h-9 w-9 items-center justify-center rounded-lg text-foreground/70 hover:bg-muted"
          aria-label="Back to Fitting Room"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <p className="truncate text-sm font-medium">{product.merchant || "Product"}</p>
      </header>

      <main className="mx-auto grid max-w-4xl grid-cols-1 gap-8 px-4 py-8 sm:px-6 md:grid-cols-2">
        <div className="relative aspect-square overflow-hidden rounded-2xl border bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={product.image_url}
            alt={product.name}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
          />
          {off > 0 ? (
            <div className="absolute left-3 top-3 rounded-md bg-emerald-600 px-2 py-0.5 text-xs font-semibold text-white">
              {off}% OFF
            </div>
          ) : null}
        </div>

        <div className="space-y-5">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              {product.merchant ? (
                <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {product.merchant}
                </span>
              ) : null}
              <Badge variant="secondary" className="text-[10px]">
                {product.category}
              </Badge>
            </div>
            <h1 className="text-xl font-bold leading-snug tracking-tight sm:text-2xl">
              {product.name}
            </h1>
          </div>

          <div className="space-y-1 border-b border-black/[0.06] pb-4">
            <div className="flex items-baseline gap-2">
              <span className="text-2xl font-bold">{formatINR(product.price)}</span>
              {off > 0 ? (
                <span className="text-sm text-muted-foreground line-through">
                  {formatINR(product.mrp)}
                </span>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground">Inclusive of all taxes</p>
          </div>

          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                {product.rating.toFixed(1)}
              </span>
              <span className="text-xs text-muted-foreground">
                ({product.review_count.toLocaleString("en-IN")} reviews)
              </span>
            </div>

            <ReviewSummarySection summary={getProductReviewSummary(product)} />

            <div className="flex items-center gap-1.5 font-medium text-emerald-700">
              <Truck className="h-4 w-4 shrink-0" />
              {product.eta ? `Get it in ${delivery}` : `Get it ${delivery}`}
            </div>
            {product.ships_from ? (
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <MapPin className="h-4 w-4 shrink-0" />
                Ships from {product.ships_from}
              </div>
            ) : null}
            {product.price >= FREE_DELIVERY_MIN_RUPEES ? (
              <p className="text-muted-foreground">Free delivery eligible</p>
            ) : null}
          </div>

          {product.description ? (
            <p className="text-sm leading-6 text-muted-foreground">{product.description}</p>
          ) : null}

          <div className="space-y-2">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button asChild className="h-11 flex-1 rounded-xl gap-2">
                <a href={visitUrl} target="_blank" rel="noopener noreferrer">
                  View on {product.merchant || "store"}
                  <ExternalLink className="h-4 w-4" />
                </a>
              </Button>
              {canFit ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 flex-1 rounded-xl gap-2"
                  onClick={moveToFittingRoom}
                >
                  <Shirt className="h-4 w-4" />
                  Move to fitting room
                </Button>
              ) : null}
            </div>

            {canLiveTryOn ? (
              <Button
                type="button"
                variant="outline"
                className="h-11 w-full rounded-xl gap-2 font-medium"
                onClick={() => setLiveTryOnOpen(true)}
              >
                <Camera className="h-4 w-4" />
                Live Try-On 📷
              </Button>
            ) : null}
          </div>
        </div>
      </main>

      {canLiveTryOn ? (
        <LiveOverlayTryOn
          product={product}
          open={liveTryOnOpen}
          onOpenChange={setLiveTryOnOpen}
        />
      ) : null}
    </div>
  );
}
