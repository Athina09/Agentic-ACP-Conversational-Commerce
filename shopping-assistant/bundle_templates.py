"""
Bundle templates — bundle type -> ordered list of sub-categories.

This is CONFIG, not logic. Add "festival", "gym", "petcare", ... by editing
`bundle_templates.json` (or `bundle_templates.yaml`) — no code change, no deploy.

    travel -> [luggage, toiletries_kit, travel_adapter, clothing]

Bundle Intelligence itself writes no allocation code: once a template gives it a
category list, the problem is identical to a Budget Intelligence basket and is
handed straight to `optimize_basket`.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path

logger = logging.getLogger(__name__)

_ROOT = Path(__file__).resolve().parent
_JSON = _ROOT / "bundle_templates.json"
_YAML = _ROOT / "bundle_templates.yaml"

# Last-resort defaults if no config file is present at all. The file is the
# source of truth; this only keeps the service importable in a bare checkout.
_FALLBACK: dict[str, list[str]] = {
    "outfit": ["top", "bottom", "footwear", "accessory"],
    "travel": ["luggage", "toiletries_kit", "travel_adapter", "clothing"],
    "grocery": ["staples", "vegetables", "dairy", "snacks"],
}

_cache: dict[str, list[str]] | None = None


def _read_config() -> dict[str, list[str]]:
    path = _JSON if _JSON.exists() else (_YAML if _YAML.exists() else None)
    if path is None:
        logger.warning("no bundle_templates.json / .yaml found in %s — using fallback", _ROOT)
        return dict(_FALLBACK)

    text = path.read_text(encoding="utf-8")
    if path.suffix.lower() in {".yaml", ".yml"}:
        import yaml  # type: ignore

        raw = yaml.safe_load(text) or {}
    else:
        raw = json.loads(text)

    if not isinstance(raw, dict):
        raise ValueError(f"{path} must contain a JSON/YAML object of bundle_type -> [categories]")

    out: dict[str, list[str]] = {}
    for bundle_type, categories in raw.items():
        if not isinstance(categories, list) or not all(isinstance(c, str) for c in categories):
            logger.warning("bundle template %r ignored: value must be a list of strings", bundle_type)
            continue
        cats = [c.strip() for c in categories if c.strip()]
        if cats:
            out[str(bundle_type).strip().lower()] = cats
    return out or dict(_FALLBACK)


def get_templates(*, refresh: bool = False) -> dict[str, list[str]]:
    """All bundle templates. Cached; pass refresh=True to re-read the file."""
    global _cache
    if _cache is None or refresh:
        _cache = _read_config()
    return _cache


# Eager module-level view, mirroring how the spec references it. Kept in sync
# with the file via get_templates(refresh=True).
BUNDLE_TEMPLATES: dict[str, list[str]] = get_templates()


def list_bundle_types() -> list[str]:
    return sorted(get_templates().keys())


def is_supported(bundle_type: str) -> bool:
    return (bundle_type or "").strip().lower() in get_templates()


def get_template(bundle_type: str) -> list[str] | None:
    """Category list for a bundle type, or None if it isn't a configured type."""
    return get_templates().get((bundle_type or "").strip().lower())
