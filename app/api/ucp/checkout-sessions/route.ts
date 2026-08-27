import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { Product } from "@/lib/domain/product";
import { rememberProducts } from "@/lib/infrastructure/persistence/catalog";
import { requestOrigin, ucpErrorResponse } from "@/lib/infrastructure/http/ucp";
import { createCheckout } from "@/lib/application/checkout/sessions";
import { checkoutCreateSchema } from "@/lib/infrastructure/http/schemas";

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
    const raw = await req.json();
    const body = checkoutCreateSchema.parse(raw);
    const products = (body.products ?? []) as Product[];
    if (products.length > 0) {
      rememberProducts(products.filter((product) => product && product.id && product.name));
    }

    const result = await createCheckout(
      body.line_items,
      body.buyer,
      requestOrigin(req),
      body.budgetConstraint
    );
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    if (error instanceof ZodError) {
      return ucpErrorResponse(error.issues[0]?.message ?? "Invalid JSON body.", 400);
    }
    return ucpErrorResponse("Invalid JSON body.", 400);
  }
}
