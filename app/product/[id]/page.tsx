import type { Metadata } from "next";
import { ProductPageClient } from "@/components/product/ProductPageClient";

export const metadata: Metadata = {
  title: "Product · ACP",
};

export default function ProductPage() {
  return <ProductPageClient />;
}
