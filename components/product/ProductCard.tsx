import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { Product } from "@/lib/catalog";
import {
  deliveryDateLabel,
  discountPercent,
  formatINR,
  FREE_DELIVERY_MIN_RUPEES,
} from "@/lib/india";

type ProductCardProps = {
  product: Product;
};

export function ProductCard({ product }: ProductCardProps) {
  const off = discountPercent(product.price, product.mrp);
  const delivery = product.eta
    ? product.eta.replace(/^in\s+/i, "")
    : deliveryDateLabel(product.delivery_days);

  return (
    <Card className="w-[248px] shrink-0 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={product.image_url}
        alt={product.name}
        referrerPolicy="no-referrer"
        className="h-40 w-full bg-muted object-cover"
      />
      <CardHeader className="space-y-1 p-3">
        <CardTitle className="text-sm leading-snug">{product.name}</CardTitle>
        {product.merchant ? (
          <p className="text-[11px] text-muted-foreground">{product.merchant}</p>
        ) : null}
        <CardDescription className="space-y-1 text-xs">
          <span className="flex flex-wrap items-baseline gap-1.5">
            <span className="text-base font-semibold text-foreground">
              {formatINR(product.price)}
            </span>
            {off > 0 ? (
              <>
                <span className="text-muted-foreground line-through">
                  {formatINR(product.mrp)}
                </span>
                <span className="font-medium text-emerald-700">{off}% off</span>
              </>
            ) : null}
          </span>
          <span className="block text-[11px] text-muted-foreground">
            Inclusive of GST
          </span>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 p-3 pt-0">
        <p className="text-[11px] text-foreground">
          <span className="font-medium text-emerald-800">
            {product.eta ? `Get it in ${delivery}` : `Get it ${delivery}`}
          </span>
          <span className="text-muted-foreground">
            {" "}
            · Ships from {product.ships_from}
          </span>
        </p>
        <p className="text-[11px] text-muted-foreground">
          ★ {product.rating.toFixed(1)} ({product.review_count.toLocaleString("en-IN")})
        </p>
        <div className="flex flex-wrap gap-1">
          <Badge variant="secondary">{product.category}</Badge>
          {product.cod ? <Badge variant="outline">COD</Badge> : null}
          {product.price >= FREE_DELIVERY_MIN_RUPEES ? (
            <Badge variant="outline">Free delivery</Badge>
          ) : null}
          {product.stock <= 0 ? <Badge variant="outline">Out of stock</Badge> : null}
        </div>
      </CardContent>
    </Card>
  );
}
