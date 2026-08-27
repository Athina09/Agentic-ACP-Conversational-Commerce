import { NextResponse } from "next/server";
import { getProductById } from "@/lib/infrastructure/persistence/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/product/[id] — product detail for ACP product pages. */
export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const id = decodeURIComponent(params.id);
  const product = getProductById(id);
  if (!product) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }
  return NextResponse.json({ product });
}
