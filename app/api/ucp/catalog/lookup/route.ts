import { NextResponse } from "next/server";
import { lookupCatalog } from "@/lib/application/checkout/ucp-catalog";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { ids?: string[] };
    if (!Array.isArray(body.ids) || body.ids.length === 0) {
      return NextResponse.json(
        {
          ucp: { version: "2026-04-08", status: "error" },
          messages: [{ type: "error", code: "invalid", content: "ids must be a non-empty array." }],
        },
        { status: 400 }
      );
    }

    return NextResponse.json(lookupCatalog(body.ids));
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
