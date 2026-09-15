"""
Config-driven merchant registry.

Add a merchant by editing merchants.json (or merchants.yaml) — no code change
as long as protocol is one of: ucp | acp | quick_commerce | serpapi.

TODO: plug in real UCP/ACP merchant endpoint_url values and api_key_env names
once you have merchant docs and credentials. Leave endpoint_url empty to skip
that merchant at runtime.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parent
DEFAULT_CONFIG = ROOT / "merchants.json"
YAML_CONFIG = ROOT / "merchants.yaml"

ProtocolName = Literal["ucp", "acp", "quick_commerce", "serpapi", "merchant_scraper"]
KNOWN_PROTOCOLS: frozenset[str] = frozenset(
    {"ucp", "acp", "quick_commerce", "serpapi", "merchant_scraper"}
)


@dataclass(frozen=True)
class Merchant:
    merchant_id: str
    protocol: ProtocolName
    endpoint_url: str
    api_key_env: str


def _load_mapping(path: Path) -> dict:
    text = path.read_text(encoding="utf-8")
    if path.suffix.lower() in {".yaml", ".yml"}:
        try:
            import yaml  # type: ignore
        except ImportError as exc:
            raise RuntimeError("PyYAML is required to load merchants.yaml") from exc
        data = yaml.safe_load(text) or {}
    else:
        data = json.loads(text)
    if not isinstance(data, dict):
        raise ValueError(f"{path} must contain a JSON/YAML object")
    return data


def _parse_merchant(raw: dict, index: int) -> Merchant | None:
    merchant_id = str(raw.get("merchant_id") or f"merchant-{index}").strip()
    protocol = str(raw.get("protocol") or "").strip().lower()
    if protocol not in KNOWN_PROTOCOLS:
        logger.warning("Skipping merchant %s: unknown protocol %s", merchant_id, protocol)
        return None
    return Merchant(
        merchant_id=merchant_id,
        protocol=protocol,  # type: ignore[arg-type]
        endpoint_url=str(raw.get("endpoint_url") or "").strip(),
        api_key_env=str(raw.get("api_key_env") or "").strip(),
    )


def load_merchants(path: Path | None = None) -> list[Merchant]:
    """Load merchants from JSON (default) or YAML if merchants.yaml exists and JSON was not passed."""
    config_path = path
    if config_path is None:
        if DEFAULT_CONFIG.exists():
            config_path = DEFAULT_CONFIG
        elif YAML_CONFIG.exists():
            config_path = YAML_CONFIG
        else:
            logger.warning("No merchants.json or merchants.yaml found in %s", ROOT)
            return []
    data = _load_mapping(config_path)
    rows = data.get("merchants")
    if not isinstance(rows, list):
        raise ValueError(f"{config_path} must have a top-level 'merchants' array")
    merchants: list[Merchant] = []
    seen: set[str] = set()
    for index, row in enumerate(rows):
        if not isinstance(row, dict):
            continue
        parsed = _parse_merchant(row, index)
        if not parsed or parsed.merchant_id in seen:
            continue
        seen.add(parsed.merchant_id)
        merchants.append(parsed)
    return merchants
