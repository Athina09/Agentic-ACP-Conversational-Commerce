import { NextResponse } from "next/server";
import { searchMerchantCatalog } from "@/lib/application/shopping/search-catalog";

export const dynamic = "force-dynamic";

export async function GET() {
  const { products, meta } = await searchMerchantCatalog({
    rawUtterance: "popular india fashion",
    searchQuery: "kurta",
    category: "ethnic",
  });
  const items = products.map((product) => ({
    id: product.id,
    title: product.name,
    price: Math.round(product.price * 100),
    mrp: Math.round(product.mrp * 100),
    currency: "INR",
    image_url: product.image_url,
    available: product.stock > 0,
    stock: product.stock,
    category: product.category,
    rating: product.rating,
    cod: product.cod,
    ships_from: product.ships_from,
    merchant: product.merchant,
    source: product.source,
  }));

  return NextResponse.json({
    ucp: { version: "2026-04-08" },
    meta: {
      usedQuickCommerce: meta.usedQuickCommerce,
      quickCommerceConfigured: meta.quickCommerceConfigured,
    },
    items,
  });
}
