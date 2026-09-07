"""Data shapes for Bundle Intelligence."""

from __future__ import annotations

from pydantic import BaseModel, Field

from budget_models import Budget
from models import Product


class UserProfile(BaseModel):
    """Soft preferences used only to break ties between otherwise-similar candidates."""

    preferred_brands: list[str] = Field(default_factory=list)
    preferred_colors: list[str] = Field(default_factory=list)


class Bundle(BaseModel):
    id: str
    type: str
    items: dict[str, Product] = Field(default_factory=dict)  # category -> selected product
    total: float = 0.0
    status: str = "ok"                                       # "ok" | "infeasible"
    category_failed: str | None = None
    delivery_summary: dict | None = None


# --- request bodies -------------------------------------------------------

class BundleBuildRequest(BaseModel):
    bundle_type: str
    budget: Budget | None = None
    profile: UserProfile | None = None


class EmergencyBundleRequest(BaseModel):
    need: str
    budget: Budget | None = None


class BuildFromAnswersRequest(BaseModel):
    bundle_type: str
    answers: dict = Field(default_factory=dict)


class SearchRequest(BaseModel):
    query: str
    budget: Budget | None = None
