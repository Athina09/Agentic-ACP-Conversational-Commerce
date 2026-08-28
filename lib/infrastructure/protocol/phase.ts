import type { ConversationState } from "@/lib/domain/chat/conversation-state";
import type { UcpCheckoutStatus } from "@/lib/domain/checkout/types";
import type { ProtocolPhase, ProtocolTraceEvent } from "@/lib/infrastructure/protocol/trace";

export const PROTOCOL_PHASES: ProtocolPhase[] = [
  "DISCOVER",
  "AWAITING_CONFIRMATION",
  "CONFIRMED",
  "COMPLETED",
];

export function phaseFromConversation(state: ConversationState): ProtocolPhase {
  switch (state) {
    case "shopping_intent":
    case "showing_results":
    case "comparing":
    case "product_selected":
      return "DISCOVER";
    case "checkout_started":
    case "awaiting_confirmation":
      return "AWAITING_CONFIRMATION";
    case "awaiting_payment":
      return "CONFIRMED";
    case "order_complete":
      return "COMPLETED";
    default:
      return "IDLE";
  }
}

export function phaseFromUcpStatus(status: UcpCheckoutStatus): ProtocolPhase | null {
  if (status === "incomplete" || status === "ready_for_complete") return "AWAITING_CONFIRMATION";
  if (status === "completed") return "COMPLETED";
  return null;
}

export function latestProtocolPhase(events: ProtocolTraceEvent[]): ProtocolPhase {
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const phase = events[i]?.phase;
    if (phase && phase !== "IDLE") return phase;
  }
  return "IDLE";
}
