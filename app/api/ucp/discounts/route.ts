import { NextResponse } from "next/server";
import { getDiscounts } from "@/lib/application/protocol/discounts";
import { UCP_VERSION } from "@/lib/domain/checkout/types";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const productId = url.searchParams.get("product_id") ?? undefined;
  const category = url.searchParams.get("category") ?? undefined;
  if (!productId && !category) {
    return NextResponse.json(
      {
        ucp: { version: UCP_VERSION, status: "error" },
        messages: [{ type: "error", code: "invalid", content: "Provide product_id or category." }],
      },
      { status: 400 }
    );
  }
  return NextResponse.json({
    ucp: { version: UCP_VERSION },
    discounts: getDiscounts({ productId, category }),
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { product_id?: string; category?: string };
    return NextResponse.json({
      ucp: { version: UCP_VERSION },
      discounts: getDiscounts({ productId: body.product_id, category: body.category }),
    });
  } catch {
    return NextResponse.json(
      {
        ucp: { version: UCP_VERSION, status: "error" },
        messages: [{ type: "error", code: "invalid", content: "Invalid JSON body." }],
      },
      { status: 400 }
    );
  }
}
