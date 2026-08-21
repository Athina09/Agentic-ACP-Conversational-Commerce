import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { Product } from "@/lib/catalog";

type ProductCardProps = {
  product: Product;
};

export function ProductCard({ product }: ProductCardProps) {
  return (
    <Card className="w-[220px] shrink-0 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={product.image_url}
        alt={product.name}
        className="h-40 w-full object-cover"
      />
      <CardHeader className="space-y-1 p-3">
        <CardTitle className="text-sm leading-snug">{product.name}</CardTitle>
        <CardDescription className="text-xs">
          ₹{product.price.toLocaleString("en-IN")}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-1 p-3 pt-0">
        <Badge variant="secondary">{product.category}</Badge>
        {product.stock <= 0 ? <Badge variant="outline">Out of stock</Badge> : null}
      </CardContent>
    </Card>
  );
}
