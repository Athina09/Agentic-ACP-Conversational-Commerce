import { ChatInput } from "@/components/chat/ChatInput";
import { ChatMessageList } from "@/components/chat/ChatMessageList";

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[640px] flex-col px-4 py-6">
      <header className="mb-4">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
          Conversational Commerce Demo
        </h1>
      </header>

      <ChatMessageList />

      <div className="mt-4 pb-[env(safe-area-inset-bottom)]">
        <ChatInput />
      </div>
    </main>
  );
}
