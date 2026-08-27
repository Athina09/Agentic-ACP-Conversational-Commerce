"use client";

import { useEffect, useRef } from "react";
import { AssistantShopTurn, liveCandidates } from "@/components/chat/AssistantShopTurn";
import { ChatEmptyState } from "@/components/chat/ChatEmptyState";
import { CompareTray } from "@/components/chat/CompareTray";
import type { ChatCommerce } from "@/components/chat/commerce";
import type { ChatMessage } from "@/lib/domain/chat/message";
import type { Personality } from "@/lib/domain/chat/personalities";
import { friendlyError } from "@/lib/domain/chat/errors";
import { shortProductTitle } from "@/lib/domain/product-title";

function pickLabel(text: string) {
  const match = text.match(/^I want this:\s*(.+)$/i);
  return match?.[1]?.trim() ?? null;
}

function UserBubble({ text }: { text: string }) {
  const pick = pickLabel(text);
  if (pick) {
    return (
      <div className="max-w-[70%] rounded-[22px] bg-[#f4f4f4] px-4 py-2.5">
        <p className="text-[11px] text-muted-foreground">This one</p>
        <p className="text-[15px] font-medium leading-5 text-foreground">{shortProductTitle(pick)}</p>
      </div>
    );
  }
  return (
    <div className="max-w-[70%] rounded-[22px] bg-[#f4f4f4] px-5 py-2.5 text-base leading-7 text-foreground">
      {text}
    </div>
  );
}

type ChatMessageListProps = {
  messages: ChatMessage[];
  onSuggest?: (utterance: string) => void;
  personality?: Personality;
  onPersonality?: (id: string) => void;
  commerce: ChatCommerce;
  onClearCompare?: () => void;
  onOpenCompare?: () => void;
};

export function ChatMessageList({
  messages = [],
  onSuggest,
  personality,
  onPersonality,
  commerce,
  onClearCompare,
  onOpenCompare,
}: ChatMessageListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const empty =
    !messages.some((message) => message.role === "user") &&
    (messages.length === 0 || messages[0]?.id === "greet" || messages[0]?.id === "welcome");

  useEffect(() => {
    if (empty) return;
    const root = listRef.current;
    if (root) {
      root.scrollTop = root.scrollHeight;
      return;
    }
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages, empty, commerce.checkoutSession, commerce.isCheckoutLoading]);

  if (empty) {
    return (
      <ChatEmptyState personality={personality} onPersonality={onPersonality} onSuggest={onSuggest} />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={listRef} className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-7 px-4 py-6">
          {messages.map((message) => {
            if (message.role === "user") {
              return (
                <div key={message.id} className="flex justify-end">
                  <UserBubble text={message.text} />
                </div>
              );
            }

            if (message.role === "loading") {
              return (
                <div key={message.id} className="flex items-center gap-3">
                  <div className="flex h-6 items-center gap-1" aria-label="Thinking">
                    <span className="thinking-dot" />
                    <span className="thinking-dot" />
                    <span className="thinking-dot" />
                  </div>
                </div>
              );
            }

            if (message.error) {
              return (
                <p key={message.id} className="text-sm text-destructive">
                  {friendlyError(message.error)}
                </p>
              );
            }

            return (
              <AssistantShopTurn
                key={message.id}
                reply={message.reply}
                shop={liveCandidates(message.candidates)}
                bundle={message.bundle}
                returnRequest={message.returnRequest}
                followUps={message.followUps}
                commerce={commerce}
                onSuggest={onSuggest}
              />
            );


          })}
          <div ref={endRef} />
        </div>
      </div>
      <CompareTray
        count={commerce.comparedProductIds.length}
        onOpen={onOpenCompare}
        onClear={onClearCompare}
      />
    </div>
  );
}
