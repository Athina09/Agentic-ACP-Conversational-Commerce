import { NextResponse } from "next/server";
import { rememberProducts, type Product } from "@/lib/catalog";
import { requestOrigin, ucpErrorResponse } from "@/lib/ucp/http";
import { createCheckout } from "@/lib/ucp/sessions";
import type { UcpBuyer, UcpLineItemInput } from "@/lib/ucp/types";

export async function GET() {
  return NextResponse.json({
    message:
      "Create a checkout with POST. Opening this URL in a browser is GET, so it cannot create a session.",
    example: {
      method: "POST",
      path: "/api/ucp/checkout-sessions",
      body: {
        line_items: [{ item: { id: "p-oxford-black" }, quantity: 1 }],
      },
    },
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      line_items?: UcpLineItemInput[];
      buyer?: UcpBuyer;
      products?: Product[];
    };

    if (Array.isArray(body.products) && body.products.length > 0) {
      rememberProducts(body.products.filter((product) => product && product.id && product.name));
    }

    if (!Array.isArray(body.line_items)) {
      return ucpErrorResponse("Request body must include a line_items array.", 400);
    }

    const result = await createCheckout(body.line_items, body.buyer, requestOrigin(req));
    return NextResponse.json(result.body, { status: result.status });
  } catch {
    return ucpErrorResponse("Invalid JSON body.", 400);
  }
}
