"""Shared HTTP helpers for protocol adapters. Timeout is 5s per merchant."""

from __future__ import annotations

import logging
import os
from typing import Any

import httpx

from merchant_registry import Merchant

logger = logging.getLogger(__name__)

ADAPTER_TIMEOUT_S = 5.0


def api_key_for(merchant: Merchant) -> str:
    if not merchant.api_key_env:
        return ""
    return os.getenv(merchant.api_key_env, "").strip()


def as_record(value: Any) -> dict[str, Any] | None:
    return value if isinstance(value, dict) else None


def extract_list(payload: Any, *keys: str) -> list[dict[str, Any]]:
    if isinstance(payload, list):
        return [row for row in payload if isinstance(row, dict)]
    if not isinstance(payload, dict):
        return []
    for key in keys:
        value = payload.get(key)
        if isinstance(value, list):
            return [row for row in value if isinstance(row, dict)]
        nested = payload.get("data")
        if isinstance(nested, dict) and isinstance(nested.get(key), list):
            return [row for row in nested[key] if isinstance(row, dict)]
    return []


async def http_json(
    method: str,
    url: str,
    *,
    headers: dict[str, str] | None = None,
    params: dict[str, Any] | None = None,
    json_body: dict[str, Any] | None = None,
    timeout: float = ADAPTER_TIMEOUT_S,
) -> Any | None:
    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.request(
                method,
                url,
                headers=headers,
                params=params,
                json=json_body,
            )
            response.raise_for_status()
            return response.json()
    except httpx.TimeoutException:
        logger.warning("adapter timeout url=%s", url)
        return None
    except httpx.HTTPError as exc:
        logger.warning("adapter HTTP error url=%s error=%s", url, exc)
        return None
    except ValueError:
        logger.warning("adapter non-JSON url=%s", url)
        return None
