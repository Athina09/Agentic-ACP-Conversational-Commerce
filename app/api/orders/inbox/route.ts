import { NextResponse } from "next/server";
import { getOrderInbox } from "@/lib/orders/inbox";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const inbox = await getOrderInbox();
    return NextResponse.json(inbox, { status: 200 });
  } catch (error) {
    console.error("Failed to load order inbox:", error);
    return NextResponse.json(
      { error: "Failed to load order inbox." },
      { status: 500 }
    );
  }
}
