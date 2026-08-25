import { NextResponse } from "next/server";
import type { Product } from "@/lib/domain/product";
import { rememberProducts } from "@/lib/infrastructure/persistence/catalog";
import { requestOrigin, ucpErrorResponse } from "@/lib/infrastructure/http/ucp";
import { createCheckout } from "@/lib/application/checkout/sessions";
import type { UcpBuyer, UcpLineItemInput } from "@/lib/domain/checkout/types";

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
