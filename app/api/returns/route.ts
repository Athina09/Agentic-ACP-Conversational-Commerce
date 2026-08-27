import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { returnCreateSchema } from "@/lib/infrastructure/http/schemas";
import { checkoutSessionStore } from "@/lib/infrastructure/ucp/session-store";
import { createReturnRequest } from "@/lib/returns/process-return";
import { getReturnStore } from "@/lib/returns/return-store";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const orderId = searchParams.get("orderId");

  const store = getReturnStore();

  if (id) {
    const request = await store.get(id);
    if (!request) {
      return NextResponse.json({ error: "Return request not found." }, { status: 404 });
    }
    return NextResponse.json({ request });
  }

  if (orderId) {
    // Return session or request info
    const storedCheckout = await checkoutSessionStore().get(orderId);
    return NextResponse.json({
      orderId,
      foundOrder: Boolean(storedCheckout),
      session: storedCheckout?.session,
    });
  }

  return NextResponse.json({ error: "Provide id or orderId parameter." }, { status: 400 });
}

export async function POST(req: Request) {
  try {
    const raw = await req.json();
    const body = returnCreateSchema.parse(raw);

    const storedCheckout = await checkoutSessionStore().get(body.orderId);
    const session = storedCheckout?.session;

    const itemId = body.itemId || session?.line_items[0]?.item.id || session?.line_items[0]?.id || "";

    const result = await createReturnRequest({
      orderId: body.orderId,
      itemId,
      reason: body.reason,
      type: body.type,
      exchangeDetails: body.exchangeDetails,
      session,
    });

    if (!result.request) {
      return NextResponse.json(
        {
          error: result.error || "Return request rejected.",
          eligibility: result.eligibility,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      request: result.request,
      instructions: result.instructions,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid request payload." },
        { status: 400 }
      );
    }
    return NextResponse.json(
      { error: "Failed to process return request." },
      { status: 500 }
    );
  }
}
