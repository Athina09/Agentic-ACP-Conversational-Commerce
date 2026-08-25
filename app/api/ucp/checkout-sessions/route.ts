import { NextResponse } from "next/server";
import { rememberProducts, type Product } from "@/lib/catalog";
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
      return NextResponse.json(
        {
          ucp: { version: "2026-04-08", status: "error" },
          messages: [
            {
              type: "error",
              code: "invalid",
              content: "Request body must include a line_items array.",
              severity: "unrecoverable",
            },
          ],
        },
        { status: 400 }
      );
    }

    const origin = new URL(req.url).origin;
    const result = await createCheckout(body.line_items, body.buyer, origin);
    return NextResponse.json(result.body, { status: result.status });
  } catch {
    return NextResponse.json(
      {
        ucp: { version: "2026-04-08", status: "error" },
        messages: [
          {
            type: "error",
            code: "invalid",
            content: "Invalid JSON body.",
            severity: "unrecoverable",
          },
        ],
      },
      { status: 400 }
    );
  }
}
