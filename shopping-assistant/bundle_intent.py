"""
Bundle intent detection for a search query.

`detect_bundle_intent("wedding shopping")` -> "wedding"
`detect_bundle_intent("wedding ring")`     -> None   (single item, don't hijack)

This never *forces* a bundle — the search layer offers it as a dismissible
suggestion. But it stays conservative on purpose: a bundle-type word sitting next
to a concrete product noun ("gaming mouse", "wedding ring", "baby monitor") is a
product search, not a bundle.

Tune `_FUZZ_WHOLE` / `_FUZZ_TOKEN` against real queries if detection feels off.
"""

from __future__ import annotations

import re

from rapidfuzz import fuzz

from bundle_templates import get_templates

# Whole-query similarity to a bundle type ("weddings", "traveling", "gameing").
_FUZZ_WHOLE = 90
# Token similarity when a "collection word" is also present ("weding kit").
_FUZZ_TOKEN = 82

# Words that signal "a set of things", not one product.
_COLLECTION_WORDS = {
    "shopping", "set", "sets", "kit", "kits", "essentials", "essential", "haul",
    "bundle", "bundles", "checklist", "list", "stuff", "things", "prep", "starter",
    "pack", "package", "combo", "collection", "setup", "wardrobe", "supplies",
    "shower", "registry", "everything", "basics", "must-haves", "musthaves",
}

# Word / phrase -> bundle type. Lets "trip", "newborn", "dorm", "diwali" resolve.
_ALIASES: dict[str, str] = {
    "trip": "travel", "vacation": "travel", "holiday": "travel", "holidays": "travel",
    "packing": "travel", "getaway": "travel", "new baby": "baby", "newborn": "baby",
    "nursery": "baby", "expecting": "baby", "dorm": "college", "hostel": "college",
    "freshman": "college", "university": "college", "back to school": "college",
    "diwali": "festival", "holi": "festival", "navratri": "festival",
    "pongal": "festival", "onam": "festival", "eid": "festival",
    "housewarming": "home", "apartment": "home", "moving in": "home",
    "kitchen setup": "home", "sangeet": "wedding", "shaadi": "wedding",
    "bridal": "wedding", "trousseau": "wedding", "getting married": "wedding",
    "groceries": "grocery", "pantry": "grocery", "kirana": "grocery",
    "weekly shop": "grocery", "battlestation": "gaming", "gaming rig": "gaming",
}


def _tokens(text: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", text.lower())


def detect_bundle_intent(query: str) -> str | None:
    q = (query or "").strip().lower()
    if not q:
        return None

    toks = _tokens(q)
    tokset = set(toks)
    types = list(get_templates().keys())
    has_collection_word = bool(tokset & _COLLECTION_WORDS)

    # 1. The whole query *is* a bundle type (allowing plurals / typos).
    for bt in types:
        if q == bt or fuzz.ratio(q, bt) >= _FUZZ_WHOLE:
            return bt

    # 2. A known alias word / phrase.
    for phrase, bt in _ALIASES.items():
        hit = phrase in q if " " in phrase else phrase in tokset
        if hit and bt in types:
            return bt

    # 3. Bundle-type word present *and* a collection word ("wedding shopping",
    #    "gaming setup", "college essentials", "baby stuff").
    if has_collection_word:
        for bt in types:
            if bt in tokset or any(fuzz.ratio(t, bt) >= _FUZZ_TOKEN for t in toks):
                return bt

    # 4. A bundle-type word next to other concrete words with no collection cue
    #    ("wedding ring", "gaming mouse", "baby monitor", "travel adapter") is a
    #    single-item search — do not suggest a bundle.
    return None
