"""Normalized product schema used by ranking, Gemini, and the /chat API."""

from typing import Any

from pydantic import BaseModel, Field


class Product(BaseModel):
    id: str
    title: str
    price: float
    currency: str = "INR"
    rating: float | None = None
    in_stock: bool = True
    image_url: str = ""
    buy_url: str = ""
    delivery_eta: str | None = None
    source: str = "quick_commerce"


class RawProduct(Product):
    """Wire shape from a product source. Extra keys are allowed until the real QC payload is known."""

    extra: dict[str, Any] = Field(default_factory=dict)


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
