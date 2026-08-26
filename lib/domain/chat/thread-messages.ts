import type { ChatMessage } from "@/lib/domain/chat/message";
import type { Product } from "@/lib/domain/product";

export function lastShopCandidates(messages: ChatMessage[]) {
  const lastShop = [...messages].reverse().find(
    (message) => message.role === "assistant" && message.candidates && message.candidates.length > 0
  );
  return lastShop && lastShop.role === "assistant" ? lastShop.candidates ?? [] : [];
}

export function uniqueProducts(products: Product[], limit = 3) {
  const unique: Product[] = [];
  const seen = new Set<string>();
  for (const product of products) {
    if (seen.has(product.id)) continue;
    seen.add(product.id);
    unique.push(product);
    if (unique.length >= limit) break;
  }
  return unique;
}

export function withoutPlaceholders(messages: ChatMessage[]) {
  return messages.filter(
    (message) => message.id !== "greet" && message.id !== "welcome" && message.role !== "loading"
  );
}

export function historyTurns(messages: ChatMessage[], windowSize: number) {
  return withoutPlaceholders(messages)
    .flatMap((message) => {
      if (message.role === "user") return [{ role: "user", text: message.text }];
      if (message.role === "assistant" && message.reply) {
        return [{ role: "assistant", text: message.reply }];
      }
      return [];
    })
    .slice(-windowSize);
}

export function nextMessageId(role: "user" | "bot" | "load") {
  return `msg-${Date.now()}-${role}`;
}
