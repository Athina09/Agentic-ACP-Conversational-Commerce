"""Product source contract — add new APIs by implementing this, not by changing ranking or Gemini."""

from typing import Protocol

from models import RawProduct


class ProductSource(Protocol):
    name: str

    def search_products(self, query: str, limit: int) -> list[RawProduct]:
        ...
