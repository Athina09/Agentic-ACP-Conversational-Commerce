import { NextRequest, NextResponse } from "next/server";
import type { Product } from "@/lib/domain/product";
import { rememberProducts } from "@/lib/infrastructure/persistence/catalog";

export const runtime = "nodejs";

/** POST /api/product/remember — keep a chat product available for Fitting Room. */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { product?: Product };
    if (!body.product?.id || !body.product.name || !body.product.image_url) {
      return NextResponse.json({ error: "Invalid product." }, { status: 400 });
    }
    rememberProducts([body.product]);
    return NextResponse.json({ ok: true, id: body.product.id });
  } catch {
    return NextResponse.json({ error: "Could not remember product." }, { status: 500 });
  }
}
