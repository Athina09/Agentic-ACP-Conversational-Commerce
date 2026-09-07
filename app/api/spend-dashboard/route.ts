import { NextResponse } from "next/server";
import { getSpendDashboard, type SpendPeriod } from "@/lib/orders/spend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PERIODS: SpendPeriod[] = ["week", "month", "all"];

/**
 * GET /api/spend-dashboard?period=week|month|all
 * Spend breakdown built from this shopper's own completed checkouts
 * (same store as /api/orders/inbox; demo seed orders excluded).
 */
export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("period");
  const period: SpendPeriod = PERIODS.includes(raw as SpendPeriod)
    ? (raw as SpendPeriod)
    : "month";
  try {
    return NextResponse.json(await getSpendDashboard(period), { status: 200 });
  } catch (error) {
    console.error("spend-dashboard failed:", error);
    return NextResponse.json({ error: "Could not load spend data." }, { status: 500 });
  }
}
