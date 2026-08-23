import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Use the UCP checkout API at POST /api/ucp/checkout-sessions. See GET /.well-known/ucp.",
    },
    { status: 501 }
  );
}
