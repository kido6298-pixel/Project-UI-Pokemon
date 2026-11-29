"""Immutable JSON-compatible payloads."""

from collections.abc import Mapping
from math import isfinite
from types import MappingProxyType


def freeze_json(value):
    if isinstance(value, Mapping):
        if not all(type(k) is str for k in value):
            raise ValueError("JSON keys must be strings")

        return MappingProxyType({
            key: freeze_json(item)
            for key, item in value.items()
        })

    if isinstance(value, (list, tuple)):
        return tuple(freeze_json(item) for item in value)

    if value is None or type(value) in (str, bool, int):
        return value

    if type(value) is float and isfinite(value):
        return value

    raise ValueError(
        f"Invalid JSON value: {type(value).__name__}"
    )
