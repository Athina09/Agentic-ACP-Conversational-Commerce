import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Not implemented. Checkout session create/update/complete/cancel arrives on Day 3.",
    },
    { status: 501 }
  );
}
