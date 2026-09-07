"""
Spend tracker: how much of a session's budget is already spoken for.

    committed  -> checked out / paid
    pending    -> in cart, not yet paid

One SpendTracker lives per session, alongside the Budget.
"""

from __future__ import annotations

from pydantic import BaseModel

from budget_models import Budget


class SpendTracker(BaseModel):
    committed: float = 0    # already checked out
    pending: float = 0      # in cart, not yet paid

    def remaining(self, budget: Budget) -> float | None:
        """Budget headroom left after committed + pending. None when no hard_limit."""
        if budget is None or budget.hard_limit is None:
            return None
        return round(budget.hard_limit - self.committed - self.pending, 2)

    # --- cart events -----------------------------------------------------
    def add_to_pending(self, amount: float) -> None:
        """Item added to cart."""
        self.pending = round(self.pending + max(0.0, amount), 2)

    def remove_from_pending(self, amount: float) -> None:
        """Item removed from cart before checkout."""
        self.pending = round(max(0.0, self.pending - max(0.0, amount)), 2)

    def move_pending_to_committed(self, amount: float) -> None:
        """Checkout: cart amount becomes committed spend."""
        moved = max(0.0, min(amount, self.pending))
        self.pending = round(self.pending - moved, 2)
        self.committed = round(self.committed + moved, 2)


# Per-session store, mirroring SESSION_BUDGETS / SESSION_GROUPS.
SESSION_SPEND: dict[str, SpendTracker] = {}


def get_tracker(session_id: str) -> SpendTracker:
    return SESSION_SPEND.setdefault(session_id, SpendTracker())
