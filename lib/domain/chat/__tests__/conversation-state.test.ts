import { describe, expect, it } from "vitest";
import { transition } from "@/lib/domain/chat/conversation-state";
import { phaseFromConversation } from "@/lib/infrastructure/protocol/phase";

describe("checkout protocol chain", () => {
  it("walks AWAITING_CONFIRMATION → CONFIRMED → COMPLETED", () => {
    let state = transition("product_selected", { type: "CHECKOUT_STARTED", sessionId: "chk_1" });
    state = transition(state, { type: "CONFIRMATION_REQUESTED" });
    expect(state).toBe("awaiting_confirmation");
    expect(phaseFromConversation(state)).toBe("AWAITING_CONFIRMATION");

    state = transition(state, { type: "PAYMENT_STARTED" });
    expect(state).toBe("awaiting_payment");
    expect(phaseFromConversation(state)).toBe("CONFIRMED");

    state = transition(state, { type: "PAYMENT_SUCCESS" });
    expect(state).toBe("order_complete");
    expect(phaseFromConversation(state)).toBe("COMPLETED");
  });
});
