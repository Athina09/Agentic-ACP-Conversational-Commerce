import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import SpendDashboard from "@/components/spend/SpendDashboard";
import { BudgetTracker } from "@/components/spend/BudgetTracker";

export const metadata: Metadata = {
  title: "Spend · ACP",
  description: "Spend breakdown and budget-vs-actual, built from your orders",
};

export default function SpendDashboardPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[#f8f9fa] text-foreground">
      <header className="sticky top-0 z-20 border-b border-black/[0.06] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4 sm:px-6">
          <Link
            href="/orders"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Back to orders"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-base font-semibold tracking-tight">Spend</h1>
            <p className="text-[11px] text-muted-foreground">
              Built from your completed orders — category, merchant, trend & budget
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-6 px-4 py-8 sm:px-6">
        <BudgetTracker />
        <SpendDashboard />
      </main>
    </div>
  );
}
