import Link from "next/link";
import { Search } from "lucide-react";

export default function NotFound() {
  return <main className="flex min-h-dvh flex-col items-center justify-center px-6 text-center"><div className="mb-5 rounded-2xl bg-muted p-4 text-primary"><Search className="h-6 w-6" /></div><p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">Page not found</p><h1 className="mt-3 text-3xl font-semibold tracking-tight">Let’s find what you came for.</h1><p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">This link may have changed, or the product may no longer be available.</p><Link href="/" className="mt-6 rounded-xl bg-primary px-5 py-3 text-sm font-medium text-primary-foreground">Back to shopping</Link></main>;
}
