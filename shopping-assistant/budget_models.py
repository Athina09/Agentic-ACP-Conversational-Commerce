"""
Budget data model + per-session budget store.

One Budget instance lives per chat session, alongside the existing session
state (gemini_agent.SESSIONS, discovery_service.SESSION_GROUPS, ...).
"""

from __future__ import annotations

from pydantic import BaseModel


class Budget(BaseModel):
    hard_limit: float | None = None      # absolute ceiling, never cross
    soft_target: float | None = None     # aim for this, flag if exceeded
    scope: str = "basket"                # "basket" or "per_item"
    currency: str = "INR"
    mode: str = "best_value"             # "cheapest" | "best_value" | "premium"


# Per-session budget store. Kept in-process to mirror the other SESSION_* dicts
# in this service; swap for a real store when sessions need to survive restarts.
SESSION_BUDGETS: dict[str, Budget] = {}


def get_budget(session_id: str) -> Budget:
    """Return the session's budget, creating an empty (no-limit) one on first use."""
    return SESSION_BUDGETS.setdefault(session_id, Budget())


def set_budget(session_id: str, budget: Budget) -> Budget:
    """Replace the session's budget."""
    SESSION_BUDGETS[session_id] = budget
    return budget
