import { NextResponse } from "next/server";
import { setSpendBudget } from "@/lib/spend/budget";
import { getSpendBudgetStatus } from "@/lib/orders/spend";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/spend-budget — the saved monthly/weekly caps + spend-so-far. */
export async function GET() {
  try {
    return NextResponse.json(await getSpendBudgetStatus());
  } catch (error) {
    console.error("spend-budget GET failed:", error);
    return NextResponse.json({ error: "Could not load budget." }, { status: 500 });
  }
}

/** POST /api/spend-budget — body: { monthly?: number, weekly?: number } (0 clears). */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { monthly?: unknown; weekly?: unknown };
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
  try {
    await setSpendBudget({ monthly: num(body.monthly), weekly: num(body.weekly) });
    return NextResponse.json(await getSpendBudgetStatus());
  } catch (error) {
    console.error("spend-budget POST failed:", error);
    return NextResponse.json({ error: "Could not save budget." }, { status: 500 });
  }
}
