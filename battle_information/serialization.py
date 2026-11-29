"""Deterministic serialization for normalized records."""

import hashlib
import json
from collections.abc import Mapping

from dataclasses import fields, is_dataclass
from enum import Enum
from math import isfinite


def normalize(value):
    if isinstance(value, Enum):
        return normalize(value.value)

    if is_dataclass(value) and not isinstance(value, type):
        return {
            item.name: normalize(getattr(value, item.name))
            for item in fields(value)
        }

    if isinstance(value, Mapping):
        if not all(type(key) is str for key in value):
            raise ValueError("JSON keys must be strings")

        return {
            key: normalize(item)
            for key, item in value.items()
        }

    if isinstance(value, (tuple, list)):
        return [normalize(item) for item in value]

    if value is None or type(value) in (str, bool, int):
        return value

    if type(value) is float and isfinite(value):
        return value

    raise ValueError(
        f"Unsupported value: {type(value).__name__}"
    )


def canonical_json(value):
    return json.dumps(
        normalize(value),
        ensure_ascii=False,
        sort_keys=True,
        separators=(",", ":"),
        allow_nan=False,
    )


def content_hash(value):
    return hashlib.sha256(
        canonical_json(value).encode("utf-8")
    ).hexdigest()
