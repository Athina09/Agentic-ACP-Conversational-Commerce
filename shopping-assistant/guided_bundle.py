"""
Guided bundle flow — a short (<=3 question) clarifier before building.

The questions are config, one small list per bundle type. `build_bundle_from_answers`
maps the answers into a `Budget` + `UserProfile` and calls the EXISTING
`bundle_builder.build_bundle` — it adds no construction logic of its own.

Only `budget` (-> Budget.hard_limit), `preferred_brands` and `preferred_colors`
(-> UserProfile) actually steer the build today. Other answers (`days`, `guests`,
`age`, ...) are captured and echoed back on the bundle for the UI, but do not yet
change category selection.
"""

from __future__ import annotations

from budget_models import Budget
from bundle_builder import build_bundle
from bundle_models import Bundle, UserProfile
from bundle_templates import is_supported, list_bundle_types

_BUDGET_Q = {"key": "budget", "question": "What's your total budget (₹)?", "type": "number"}
_BRANDS_Q = {"key": "preferred_brands", "question": "Any brands you prefer?", "type": "text"}
_COLORS_Q = {"key": "preferred_colors", "question": "Any colours you're going for?", "type": "text"}

GUIDED_QUESTIONS: dict[str, list[dict]] = {
    "outfit": [
        {"key": "occasion", "question": "What's the occasion?", "type": "text"},
        _BUDGET_Q,
        _COLORS_Q,
    ],
    "travel": [
        {"key": "days", "question": "How many days?", "type": "number"},
        _BUDGET_Q,
        _BRANDS_Q,
    ],
    "college": [
        _BUDGET_Q,
        {"key": "stream", "question": "What are you studying (helps pick a laptop accessory)?", "type": "text"},
    ],
    "gaming": [
        _BUDGET_Q,
        {"key": "platform", "question": "PC or console?", "type": "text"},
        _BRANDS_Q,
    ],
    "home": [
        _BUDGET_Q,
        {"key": "home_size", "question": "1BHK, 2BHK, or bigger?", "type": "text"},
    ],
    "wedding": [
        _BUDGET_Q,
        _BRANDS_Q,
        _COLORS_Q,
    ],
    "festival": [
        {"key": "festival", "question": "Which festival?", "type": "text"},
        _BUDGET_Q,
        _COLORS_Q,
    ],
    "baby": [
        {"key": "age", "question": "Newborn, or a few months old?", "type": "text"},
        _BUDGET_Q,
        _BRANDS_Q,
    ],
    "grocery": [
        _BUDGET_Q,
        {"key": "household_size", "question": "How many people in the household?", "type": "number"},
    ],
}


def get_guided_questions(bundle_type: str) -> list[dict]:
    """Clarifying questions for a bundle type. `[]` for an unknown type."""
    key = (bundle_type or "").strip().lower()
    if not is_supported(key):
        return []
    # Every supported type gets at least a budget question.
    return GUIDED_QUESTIONS.get(key, [_BUDGET_Q])


def _to_list(value) -> list[str]:
    if value is None:
        return []
    if isinstance(value, (list, tuple)):
        return [str(v).strip() for v in value if str(v).strip()]
    return [p.strip() for p in str(value).replace("/", ",").split(",") if p.strip()]


def _to_number(value) -> float | None:
    try:
        n = float(str(value).replace(",", "").replace("₹", "").strip())
        return n if n > 0 else None
    except (TypeError, ValueError):
        return None


def answers_to_budget(answers: dict) -> Budget | None:
    """A Budget from the answers, or None when no numeric budget was given."""
    limit = _to_number(answers.get("budget"))
    if limit is None:
        return None
    return Budget(hard_limit=limit, mode="best_value", scope="basket", currency="INR")


def answers_to_profile(answers: dict) -> UserProfile | None:
    brands = _to_list(answers.get("preferred_brands"))
    colors = _to_list(answers.get("preferred_colors"))
    if not brands and not colors:
        return None
    return UserProfile(preferred_brands=brands, preferred_colors=colors)


async def build_bundle_from_answers(bundle_type: str, answers: dict) -> Bundle:
    """Map answers -> Budget + UserProfile, then reuse build_bundle unchanged."""
    from bundle_builder import UnsupportedBundleType

    key = (bundle_type or "").strip().lower()
    if not is_supported(key):
        raise UnsupportedBundleType(
            f"unknown bundle type {bundle_type!r}; supported: {', '.join(list_bundle_types())}"
        )
    answers = answers or {}
    budget = answers_to_budget(answers)
    profile = answers_to_profile(answers)
    return await build_bundle(key, budget, profile)
