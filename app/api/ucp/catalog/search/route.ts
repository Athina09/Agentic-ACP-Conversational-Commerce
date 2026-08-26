import { NextResponse } from "next/server";
import { searchCatalog } from "@/lib/application/checkout/ucp-catalog";

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      query?: string;
      filters?: { categories?: string[]; price?: { min?: number; max?: number } };
      pagination?: { limit?: number };
    };

    if (!body.query && !body.filters) {
      return NextResponse.json(
        {
          ucp: { version: "2026-04-08", status: "error" },
          messages: [
            {
              type: "error",
              code: "invalid",
              content: "Provide query or filters.",
            },
          ],
        },
        { status: 400 }
      );
    }

    const result = await searchCatalog({
      query: body.query,
      context: { currency: "INR", country: "IN" },
      filters: body.filters,
      pagination: body.pagination,
    });
    return NextResponse.json(result);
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
