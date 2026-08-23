import { ChatShell } from "@/components/chat/ChatShell";
import { SiteFooter } from "@/components/layout/SiteFooter";
import { SiteHeader } from "@/components/layout/SiteHeader";

export default function Home() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 py-5">
        <header className="mb-3">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            What are you looking for?
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Ask in everyday Indian English — formals, kurtas, monsoon gear, festive wear.
          </p>
        </header>
        <ChatShell />
      </main>
      <SiteFooter />
    </div>
  );
}
