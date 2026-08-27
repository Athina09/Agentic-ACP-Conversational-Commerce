export type ConversationState =
  | "idle"
  | "chatting"
  | "shopping_intent"
  | "showing_results"
  | "comparing"
  | "product_selected"
  | "checkout_started"
  | "awaiting_confirmation"
  | "awaiting_payment"
  | "order_complete"
  | "error";

export type ConversationEvent =
  | { type: "USER_MESSAGE"; text: string }
  | { type: "RESULTS_LOADED"; count: number }
  | { type: "NO_RESULTS" }
  | { type: "PRODUCT_SELECTED"; productId: string }
  | { type: "PRODUCT_DESELECTED" }
  | { type: "COMPARE_OPENED" }
  | { type: "COMPARE_CLOSED" }
  | { type: "CHECKOUT_STARTED"; sessionId: string }
  | { type: "CONFIRMATION_REQUESTED" }
  | { type: "PAYMENT_STARTED" }
  | { type: "PAYMENT_SUCCESS" }
  | { type: "PAYMENT_FAILED"; reason: string }
  | { type: "ORDER_CANCELLED" }
  | { type: "ERROR"; message: string };

export function transition(state: ConversationState, event: ConversationEvent): ConversationState {
  switch (state) {
    case "idle":
    case "chatting":
      if (event.type === "USER_MESSAGE") return "shopping_intent";
      return state;
    case "shopping_intent":
      if (event.type === "RESULTS_LOADED") return "showing_results";
      if (event.type === "NO_RESULTS") return "chatting";
      if (event.type === "ERROR") return "error";
      return state;
    case "showing_results":
      if (event.type === "PRODUCT_SELECTED") return "product_selected";
      if (event.type === "COMPARE_OPENED") return "comparing";
      if (event.type === "USER_MESSAGE") return "shopping_intent";
      return state;
    case "comparing":
      if (event.type === "PRODUCT_SELECTED") return "product_selected";
      if (event.type === "COMPARE_CLOSED") return "showing_results";
      if (event.type === "USER_MESSAGE") return "shopping_intent";
      return state;
    case "product_selected":
      if (event.type === "CHECKOUT_STARTED") return "checkout_started";
      if (event.type === "PRODUCT_DESELECTED") return "showing_results";
      if (event.type === "USER_MESSAGE") return "shopping_intent";
      return state;
    case "checkout_started":
      if (event.type === "CONFIRMATION_REQUESTED") return "awaiting_confirmation";
      if (event.type === "PAYMENT_STARTED") return "awaiting_payment";
      if (event.type === "ORDER_CANCELLED") return "product_selected";
      return state;
    case "awaiting_confirmation":
      if (event.type === "PAYMENT_STARTED") return "awaiting_payment";
      if (event.type === "PAYMENT_SUCCESS") return "order_complete";
      if (event.type === "ORDER_CANCELLED") return "product_selected";
      if (event.type === "USER_MESSAGE") return "shopping_intent";
      return state;
    case "awaiting_payment":
      if (event.type === "PAYMENT_SUCCESS") return "order_complete";
      if (event.type === "PAYMENT_FAILED") return "checkout_started";
      if (event.type === "USER_MESSAGE") return "shopping_intent";
      return state;
    case "order_complete":
      if (event.type === "USER_MESSAGE") return "shopping_intent";
      return state;
    case "error":
      if (event.type === "USER_MESSAGE") return "shopping_intent";
      return "idle";
    default:
      return state;
  }
}
