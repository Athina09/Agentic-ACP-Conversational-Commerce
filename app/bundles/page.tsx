import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BundleBuilder } from "@/components/bundles/BundleBuilder";

export const metadata: Metadata = {
  title: "Bundles · ACP",
  description: "Guided, grocery re-order, and custom shopping bundles",
};

export default function BundlesPage() {
  return (
    <div className="flex min-h-dvh flex-col bg-[#f8f9fa] text-foreground">
      <header className="sticky top-0 z-20 border-b border-black/[0.06] bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-4xl items-center gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            aria-label="Back to chat"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div>
            <h1 className="text-base font-semibold tracking-tight">Bundles</h1>
            <p className="text-[11px] text-muted-foreground">
              One request → the whole set, filled from live listings
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
        <BundleBuilder />
      </main>
    </div>
  );
}
