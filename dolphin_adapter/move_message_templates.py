"""Persistent diagnostic move-message templates."""

from pathlib import Path
from hashlib import sha256
import base64
import binascii
import json
import re

import numpy as np

from dolphin_adapter.move_message_recognition import (
    MoveMessageRecognizer,
    NORMALIZED_SHAPE,
    MOVE_REGION,
    WHITE_THRESHOLD,
    ROW_THRESHOLD,
    MIN_SCORE,
    MIN_MARGIN
)

DEFAULT_TEMPLATE_PATH = Path(__file__).with_name(
    "move_message_templates.json"
)

MAX_TEMPLATE_BYTES = 4 * 1024 * 1024
MAX_TEMPLATES = 1024


def recognition_settings():

    return {
        "normalized_shape": list(NORMALIZED_SHAPE),
        "move_region": list(MOVE_REGION),
        "white_threshold": WHITE_THRESHOLD,
        "row_threshold": ROW_THRESHOLD,
        "min_score": MIN_SCORE,
        "min_margin": MIN_MARGIN
    }


def encode_template(move, mask, source_sha256):

    if not isinstance(move, str) or not re.fullmatch(
        r"[a-z0-9]+", move
    ):
        raise ValueError("Invalid move identifier")

    if (
        not isinstance(mask, np.ndarray)
        or mask.shape != NORMALIZED_SHAPE
        or mask.dtype != np.bool_
        or not mask.any()
    ):
        raise ValueError("Invalid template mask")

    if not isinstance(source_sha256, str) or not re.fullmatch(
        r"[a-f0-9]{64}", source_sha256
    ):
        raise ValueError("Invalid source hash")

    packed = np.packbits(
        mask.reshape(-1),
        bitorder="big"
    ).tobytes()

    return {
        "move": move,
        "source_sha256": source_sha256,
        "mask_sha256": sha256(
            mask.tobytes()
        ).hexdigest(),
        "encoding": "packbits-base64",
        "white_pixels": int(mask.sum()),
        "data": base64.b64encode(
            packed
        ).decode("ascii")
    }


def decode_template(record):

    if not isinstance(record, dict):
        raise ValueError("Invalid template record")

    if record.get("encoding") != "packbits-base64":
        raise ValueError("Unsupported encoding")

    data = record.get("data")

    if not isinstance(data, str):
        raise ValueError("Invalid encoded data")

    expected_bits = (
        NORMALIZED_SHAPE[0] * NORMALIZED_SHAPE[1]
    )

    expected_bytes = (expected_bits + 7) // 8

    expected_encoded = (
        (expected_bytes + 2) // 3
    ) * 4

    if len(data) != expected_encoded:
        raise ValueError("Invalid encoded length")

    try:
        packed = base64.b64decode(
            data,
            validate=True
        )
    except (ValueError, binascii.Error) as exc:
        raise ValueError("Invalid base64") from exc

    if len(packed) != expected_bytes:
        raise ValueError("Invalid packed length")

    mask = np.unpackbits(
        np.frombuffer(packed, dtype=np.uint8),
        bitorder="big"
    )[:expected_bits].reshape(
        NORMALIZED_SHAPE
    ).astype(bool)

    expected = encode_template(
        record.get("move"),
        mask,
        record.get("source_sha256")
    )

    for field, value in expected.items():

        if record.get(field) != value:
            raise ValueError(
                "Template integrity mismatch: " + field
            )

    return expected["move"], mask


def load_move_templates(path=None):

    path = (
        DEFAULT_TEMPLATE_PATH
        if path is None
        else Path(path)
    )

    if path.stat().st_size > MAX_TEMPLATE_BYTES:
        raise ValueError("Template file too large")

    document = json.loads(
        path.read_text(encoding="utf-8")
    )

    if not isinstance(document, dict):
        raise ValueError("Invalid template document")

    if (
        type(document.get("schema_version")) is not int
        or document["schema_version"] != 1
    ):
        raise ValueError("Unsupported schema")

    if document.get("settings") != recognition_settings():
        raise ValueError("Recognition settings mismatch")

    for field in (
        "recognition_calibrated",
        "independent_accuracy_verified",
        "formal_event_authorized",
        "usable_for_inference",
        "execution_authorized",
        "ready_for_execution"
    ):
        if document.get(field) is not False:
            raise ValueError(
                "Unsafe template metadata: " + field
            )

    if document.get("diagnostic_only") is not True:
        raise ValueError("Diagnostic isolation required")

    records = document.get("templates")

    if (
        not isinstance(records, list)
        or not 2 <= len(records) <= MAX_TEMPLATES
    ):
        raise ValueError("Invalid template count")

    templates = {}
    identities = set()
    mask_owners = {}

    for record in records:

        move, mask = decode_template(record)

        identity = (
            move,
            record["mask_sha256"]
        )

        if identity in identities:
            raise ValueError("Duplicate template")

        identities.add(identity)

        previous_owner = mask_owners.get(
            record["mask_sha256"]
        )

        if (
            previous_owner is not None
            and previous_owner != move
        ):
            raise ValueError(
                "Conflicting template classes"
            )

        mask_owners[
            record["mask_sha256"]
        ] = move

        templates.setdefault(
            move, []
        ).append(mask)

    if len(templates) < 2:
        raise ValueError("Insufficient move classes")

    return templates


def load_move_recognizer(path=None):

    return MoveMessageRecognizer(
        load_move_templates(path)
    )