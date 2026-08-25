import { NextResponse } from "next/server";
import { getProductById } from "@/lib/infrastructure/persistence/catalog";
import { toUcpProduct } from "@/lib/application/checkout/ucp-catalog";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { id?: string };
    if (!body.id) {
      return NextResponse.json(
        {
          ucp: { version: "2026-04-08", status: "error" },
          messages: [{ type: "error", code: "invalid", content: "id is required." }],
        },
        { status: 400 }
      );
    }

    const product = getProductById(body.id);
    if (!product) {
      return NextResponse.json(
        {
          ucp: { version: "2026-04-08", status: "error" },
          messages: [{ type: "error", code: "not_found", content: `Unknown product '${body.id}'.` }],
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ucp: { version: "2026-04-08" },
      product: toUcpProduct(product),
    });
  } catch {
    return NextResponse.json(
      {
        ucp: { version: "2026-04-08", status: "error" },
        messages: [{ type: "error", code: "invalid", content: "Invalid JSON body." }],
      },
      { status: 400 }
    );
  }
}
