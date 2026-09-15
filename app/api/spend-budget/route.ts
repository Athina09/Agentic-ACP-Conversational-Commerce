import { NextResponse } from "next/server";
import { getSpendBudget, setSpendBudget } from "@/lib/spend/budget";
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
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      !["monthly", "weekly"].some((key) => key in body) ||
      [body.monthly, body.weekly].some((value) => value !== undefined && (typeof value !== "number" || !Number.isFinite(value) || value < 0))) {
    return NextResponse.json({ error: "Provide a non-negative monthly or weekly budget. Zero clears a limit." }, { status: 400 });
  }
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : undefined);
  try {
    const previous = await getSpendBudget();
    await setSpendBudget({ monthly: body.monthly === undefined ? previous.monthly : num(body.monthly), weekly: body.weekly === undefined ? previous.weekly : num(body.weekly) });
    return NextResponse.json(await getSpendBudgetStatus());
  } catch (error) {
    console.error("spend-budget POST failed:", error);
    return NextResponse.json({ error: "Could not save budget." }, { status: 500 });
  }
}
