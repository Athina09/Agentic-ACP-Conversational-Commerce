"""Normalized product schema used by ranking, Gemini, discovery, and the API."""

from typing import Any, Literal

from pydantic import BaseModel, Field

from budget_models import Budget

SourceProtocol = Literal["ucp", "acp", "quick_commerce", "serpapi"]


class Product(BaseModel):
    id: str
    title: str
    price: float
    currency: str = "INR"
    rating: float | None = None
    in_stock: bool | None = True
    image_url: str = ""
    buy_url: str = ""
    delivery_eta: str | None = None
    seller: str = ""
    specs: dict[str, Any] = Field(default_factory=dict)
    source: str = "quick_commerce"
    source_type: str = "quick_commerce"
    brand: str | None = None
    category: str | None = None


class RawProduct(Product):
    """Wire shape from a product source. Extra keys are allowed until the real payload is known."""

    extra: dict[str, Any] = Field(default_factory=dict)


class ProductGroup(BaseModel):
    group_id: str
    product_name: str
    offers: list[Product]


class RankedSearchResult(BaseModel):
    requested: int
    found: int
    products: list[Product]


class ChatRequest(BaseModel):
    session_id: str
    message: str


class ChatResponse(BaseModel):
    reply: str
    products: list[Product] | None = None
    groups: list[ProductGroup] | None = None


class DiscoverResponse(BaseModel):
    query: str
    requested: int
    group_count: int
    groups: list[ProductGroup]


# --- Budget Intelligence request/response shapes ---------------------------

class BudgetRequest(BaseModel):
    session_id: str
    budget: Budget


class BudgetStatusResponse(BaseModel):
    session_id: str
    budget: Budget
    committed: float
    pending: float
    remaining: float | None = None


class BasketOptimizeRequest(BaseModel):
    session_id: str
    categories: list[str]
