"""Diagnostic actor and move message recognition."""

from pathlib import Path
from hashlib import sha256
import base64
import json

import numpy as np
from PIL import Image

from dolphin_adapter.move_message_recognition import (
    normalize_move_mask,
    compare_move_masks
)

from dolphin_adapter.move_message_templates import (
    load_move_recognizer
)

ACTOR_REGION = (0, 150, 1000, 205)
ACTOR_THRESHOLD = 235
ACTOR_PREFIX_RATIO = 6.0
ACTOR_MIN_SCORE = 0.85
ACTOR_MIN_MARGIN = 0.20
ACTOR_SHAPE = (64, 512)

DEFAULT_ACTOR_TEMPLATE_PATH = Path(
    __file__
).with_name("actor_message_templates.json")

SAFETY_FLAGS = (
    "actor_verified",
    "move_execution_verified",
    "damage_verified",
    "recognition_calibrated",
    "event_coverage_confirmed",
    "formal_event_authorized",
    "usable_for_inference",
    "execution_authorized",
    "ready_for_execution"
)


def actor_settings():

    return {
        "region": list(ACTOR_REGION),
        "threshold": ACTOR_THRESHOLD,
        "prefix_ratio": ACTOR_PREFIX_RATIO,
        "min_score": ACTOR_MIN_SCORE,
        "min_margin": ACTOR_MIN_MARGIN,
        "shape": list(ACTOR_SHAPE)
    }


def extract_actor_prefix(image):

    if image.size != (1000, 800):
        raise ValueError("Invalid image size")

    rgb = np.asarray(
        image.convert("RGB").crop(ACTOR_REGION)
    ).astype(np.int16)

    minimum = rgb.min(axis=2)
    maximum = rgb.max(axis=2)

    mask = (
        (minimum >= ACTOR_THRESHOLD)
        & ((maximum - minimum) <= 35)
    )

    normalized = normalize_move_mask(mask)

    if normalized is None:
        return None

    left, top, right, bottom = normalized["bounds"]

    height = bottom - top

    if height <= 0:
        return None

    width = round(height * ACTOR_PREFIX_RATIO)

    if width < 40 or right - left < width:
        return None

    prefix = mask[
        top:bottom,
        left:left + width
    ]

    new_width = round(width * 48 / height)

    if not 1 <= new_width <= 496:
        return None

    resized = Image.fromarray(
        prefix.astype(np.uint8) * 255
    ).resize(
        (new_width, 48),
        Image.Resampling.NEAREST
    )

    canvas = np.zeros(
        ACTOR_SHAPE,
        dtype=bool
    )

    canvas[
        8:56,
        8:8 + new_width
    ] = np.asarray(resized) > 0

    if not canvas.any():
        return None

    return canvas


def validate_mask(mask):

    if (
        not isinstance(mask, np.ndarray)
        or mask.shape != ACTOR_SHAPE
        or mask.dtype != np.bool_
        or not mask.any()
    ):
        raise ValueError("Invalid actor template")


def encode_actor_template(actor, mask, source_hash):

    if actor not in ("own", "enemy"):
        raise ValueError("Invalid actor")

    validate_mask(mask)

    if (
        not isinstance(source_hash, str)
        or len(source_hash) != 64
        or any(
            c not in "0123456789abcdef"
            for c in source_hash
        )
    ):
        raise ValueError("Invalid source hash")

    packed = np.packbits(
        mask.reshape(-1),
        bitorder="big"
    ).tobytes()

    return {
        "actor": actor,
        "source_sha256": source_hash,
        "mask_sha256": sha256(
            mask.tobytes()
        ).hexdigest(),
        "white_pixels": int(mask.sum()),
        "encoding": "packbits-base64",
        "data": base64.b64encode(
            packed
        ).decode("ascii")
    }


def decode_actor_template(record):

    if not isinstance(record, dict):
        raise ValueError("Invalid actor record")

    if record.get("encoding") != "packbits-base64":
        raise ValueError("Invalid encoding")

    data = record.get("data")

    expected_bytes = (
        ACTOR_SHAPE[0] * ACTOR_SHAPE[1]
    ) // 8

    expected_length = (
        (expected_bytes + 2) // 3
    ) * 4

    if (
        not isinstance(data, str)
        or len(data) != expected_length
    ):
        raise ValueError("Invalid encoded length")

    packed = base64.b64decode(
        data,
        validate=True
    )

    if len(packed) != expected_bytes:
        raise ValueError("Invalid packed length")

    mask = np.unpackbits(
        np.frombuffer(
            packed,
            dtype=np.uint8
        ),
        bitorder="big"
    ).reshape(ACTOR_SHAPE).astype(bool)

    expected = encode_actor_template(
        record.get("actor"),
        mask,
        record.get("source_sha256")
    )

    if record != expected:
        raise ValueError("Actor template integrity mismatch")

    return record["actor"], mask


def load_actor_templates(path=None):

    path = (
        DEFAULT_ACTOR_TEMPLATE_PATH
        if path is None
        else Path(path)
    )

    if path.stat().st_size > 1024 * 1024:
        raise ValueError("Actor template file too large")

    document = json.loads(
        path.read_text(encoding="utf-8")
    )

    if not isinstance(document, dict):
        raise ValueError("Invalid actor template document")

    if (
        type(document.get("schema_version")) is not int
        or document["schema_version"] != 1
    ):
        raise ValueError("Unsupported schema")

    if document.get("settings") != actor_settings():
        raise ValueError("Actor settings mismatch")

    for field in SAFETY_FLAGS:
        if document.get(field) is not False:
            raise ValueError("Unsafe metadata: " + field)

    if document.get("diagnostic_only") is not True:
        raise ValueError("Diagnostic isolation required")

    records = document.get("templates")

    if not isinstance(records, list) or len(records) != 2:
        raise ValueError("Invalid actor template count")

    templates = {}

    for record in records:

        actor, mask = decode_actor_template(record)

        if actor in templates:
            raise ValueError("Duplicate actor")

        templates[actor] = mask

    if set(templates) != {"own", "enemy"}:
        raise ValueError("Missing actor class")

    if np.array_equal(
        templates["own"],
        templates["enemy"]
    ):
        raise ValueError("Conflicting actor templates")

    return templates


def classify_actor_mask(mask, templates):

    result = {
        "actor_candidate": None,
        "enemy_score": None,
        "own_score": None,
        "actor_reason": "missing_actor_prefix"
    }

    if mask is None:
        return result

    validate_mask(mask)

    enemy_score = float(
        compare_move_masks(
            templates["enemy"],
            mask
        )
    )

    own_score = float(
        compare_move_masks(
            templates["own"],
            mask
        )
    )

    result.update({
        "enemy_score": enemy_score,
        "own_score": own_score,
        "actor_reason": "ambiguous_actor"
    })

    if (
        enemy_score >= ACTOR_MIN_SCORE
        and enemy_score - own_score >= ACTOR_MIN_MARGIN
    ):

        result["actor_candidate"] = "enemy"
        result["actor_reason"] = "enemy_template_match"

    elif (
        own_score >= ACTOR_MIN_SCORE
        and own_score - enemy_score >= ACTOR_MIN_MARGIN
    ):

        result["actor_candidate"] = "own"
        result["actor_reason"] = "own_template_match"

    return result


class ActorMoveMessageRecognizer:

    def __init__(self, templates=None):

        if templates is None:
            templates = load_actor_templates()

        if set(templates) != {"own", "enemy"}:
            raise ValueError("Invalid actor classes")

        self._templates = {}

        for actor, mask in templates.items():

            validate_mask(mask)

            self._templates[actor] = mask.copy()

        if np.array_equal(
            self._templates["own"],
            self._templates["enemy"]
        ):
            raise ValueError("Conflicting actor templates")

        self._move_recognizer = load_move_recognizer()

    def recognize(self, image):

        if image.size != (1000, 800):
            raise ValueError("Invalid image size")

        move_result = self._move_recognizer.recognize(
            image
        )

        result = {
            "schema_version": 1,
            "move_candidate": move_result["move_candidate"],
            "move_recognition": move_result,
            "actor_candidate": None,
            "enemy_score": None,
            "own_score": None,
            "actor_reason": "move_recognition_held",
            "message_candidate": False,
            "diagnostic_only": True,
            "full_prefix_verified": False,
            "arbitrary_nickname_support_verified": False
        }

        result.update({
            field: False
            for field in SAFETY_FLAGS
        })

        if result["move_candidate"] is None:
            return result

        result.update(
            classify_actor_mask(
                extract_actor_prefix(image),
                self._templates
            )
        )

        result["message_candidate"] = (
            result["actor_candidate"] is not None
        )

        return result