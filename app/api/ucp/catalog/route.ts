import { NextResponse } from "next/server";
import { getProducts } from "@/lib/infrastructure/persistence/catalog";
import { searchMerchantCatalog } from "@/lib/application/shopping/search-catalog";

export async function GET() {
  await searchMerchantCatalog({
    rawUtterance: "popular india fashion",
    searchQuery: "kurta",
    category: "ethnic",
  });
  const items = getProducts().map((product) => ({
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
  }));

  return NextResponse.json({
    ucp: { version: "2026-04-08" },
    items,
  });
}
