"""
Checkout state machine — one CheckoutState per session, alongside the other
SESSION_* stores (chat history, Budget, SpendTracker, Cart).

Only valid FORWARD transitions are allowed. In particular there is no path from
CART_BUILT (or earlier) straight to CONFIRMED / PAYMENT_PROCESSING / COMPLETED:
every purchase must pass through AWAITING_CONFIRMATION. This is the structural
half of the confirmation gate (see confirmation.py for the flag half).
"""

from __future__ import annotations

from enum import Enum


class CheckoutState(str, Enum):
    SEARCHING = "searching"
    CART_BUILT = "cart_built"
    AWAITING_CONFIRMATION = "awaiting_confirmation"
    CONFIRMED = "confirmed"
    PAYMENT_PROCESSING = "payment_processing"
    COMPLETED = "completed"
    FAILED = "failed"


# Allowed next states for each state. Same-state is always allowed (idempotent).
# FAILED is reachable from any non-terminal state (an abort is always valid).
_FORWARD: dict[CheckoutState, set[CheckoutState]] = {
    CheckoutState.SEARCHING: {CheckoutState.CART_BUILT},
    CheckoutState.CART_BUILT: {
        CheckoutState.SEARCHING,            # rebuild / search again
        CheckoutState.AWAITING_CONFIRMATION,
    },
    CheckoutState.AWAITING_CONFIRMATION: {
        CheckoutState.CART_BUILT,           # user asked to change the cart
        CheckoutState.CONFIRMED,
    },
    CheckoutState.CONFIRMED: {CheckoutState.PAYMENT_PROCESSING},
    CheckoutState.PAYMENT_PROCESSING: {CheckoutState.COMPLETED, CheckoutState.FAILED},
    CheckoutState.COMPLETED: set(),         # terminal
    CheckoutState.FAILED: {CheckoutState.SEARCHING},  # start over
}

_NON_TERMINAL = {
    CheckoutState.SEARCHING,
    CheckoutState.CART_BUILT,
    CheckoutState.AWAITING_CONFIRMATION,
    CheckoutState.CONFIRMED,
    CheckoutState.PAYMENT_PROCESSING,
}

SESSION_STATES: dict[str, CheckoutState] = {}


class InvalidTransition(RuntimeError):
    """Raised when a caller tries to skip or reverse a checkout step."""


def get_state(session_id: str) -> CheckoutState:
    return SESSION_STATES.setdefault(session_id, CheckoutState.SEARCHING)


def can_transition(current: CheckoutState, new_state: CheckoutState) -> bool:
    if new_state == current:
        return True
    if new_state == CheckoutState.FAILED and current in _NON_TERMINAL:
        return True
    return new_state in _FORWARD.get(current, set())


def transition(session_id: str, new_state: CheckoutState) -> CheckoutState:
    """Advance the session's checkout state. Raises InvalidTransition on a skip/reverse."""
    current = get_state(session_id)
    if not can_transition(current, new_state):
        raise InvalidTransition(
            f"illegal checkout transition {current.value} -> {new_state.value} "
            f"(session {session_id}); AWAITING_CONFIRMATION cannot be skipped"
        )
    SESSION_STATES[session_id] = new_state
    return new_state


def reset_state(session_id: str) -> None:
    SESSION_STATES[session_id] = CheckoutState.SEARCHING
