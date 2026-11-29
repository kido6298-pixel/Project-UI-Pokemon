"""Experimental move-message recognition.

Diagnostic only. A recognized message does not establish
move execution, damage, actor identity, or event coverage.
"""

import numpy as np
from PIL import Image

IMAGE_SIZE = (1000, 800)
MOVE_REGION = (0, 205, 1000, 290)
WHITE_THRESHOLD = 220
ROW_THRESHOLD = 5
MIN_SCORE = 0.85
MIN_MARGIN = 0.20
NORMALIZED_SHAPE = (64, 512)


def extract_move_mask(image):

    if image.size != IMAGE_SIZE:
        raise ValueError("Invalid image size")

    rgb = np.asarray(
        image.convert("RGB").crop(MOVE_REGION)
    ).astype(np.int16)

    minimum = rgb.min(axis=2)
    maximum = rgb.max(axis=2)

    return (
        (minimum >= WHITE_THRESHOLD)
        & ((maximum - minimum) <= 35)
    )


def contiguous_runs(values):

    result = []
    start = None

    for index, value in enumerate(values):

        if value and start is None:
            start = index

        elif not value and start is not None:
            result.append((start, index))
            start = None

    if start is not None:
        result.append((start, len(values)))

    return result


def normalize_move_mask(mask):

    if (
        not isinstance(mask, np.ndarray)
        or mask.ndim != 2
        or mask.dtype != np.bool_
    ):
        raise ValueError("Invalid binary mask")

    bands = contiguous_runs(
        mask.sum(axis=1) >= ROW_THRESHOLD
    )

    candidates = []

    for top, bottom in bands:

        height = bottom - top

        if not 18 <= height <= 80:
            continue

        band = mask[top:bottom]

        columns = np.flatnonzero(
            band.any(axis=0)
        )

        if len(columns) == 0:
            continue

        left = int(columns[0])
        right = int(columns[-1]) + 1

        width = right - left

        if width < 80:
            continue

        cropped = band[:, left:right]
        density = float(cropped.mean())

        if not 0.04 <= density <= 0.75:
            continue

        candidates.append({
            "mask": cropped,
            "bounds": [
                left, top, right, bottom
            ],
            "pixels": int(cropped.sum()),
            "density": density
        })

    if not candidates:
        return None

    selected = max(
        candidates,
        key=lambda row: row["pixels"]
    )

    cropped = selected["mask"]
    height, width = cropped.shape

    scale = min(
        48 / height,
        496 / width
    )

    new_width = max(
        1, round(width * scale)
    )

    new_height = max(
        1, round(height * scale)
    )

    resized = Image.fromarray(
        cropped.astype(np.uint8) * 255
    ).resize(
        (new_width, new_height),
        Image.Resampling.NEAREST
    )

    canvas = np.zeros(
        NORMALIZED_SHAPE,
        dtype=bool
    )

    x = (512 - new_width) // 2
    y = (64 - new_height) // 2

    canvas[
        y:y + new_height,
        x:x + new_width
    ] = np.asarray(resized) > 0

    return {
        "mask": canvas,
        "bounds": selected["bounds"],
        "original_width": width,
        "original_height": height,
        "density": selected["density"]
    }


def extract_normalized_move(image):

    return normalize_move_mask(
        extract_move_mask(image)
    )


def compare_move_masks(first, second):

    for mask in (first, second):

        if (
            not isinstance(mask, np.ndarray)
            or mask.shape != NORMALIZED_SHAPE
            or mask.dtype != np.bool_
        ):
            raise ValueError("Invalid normalized mask")

    total = int(first.sum() + second.sum())

    if total == 0:
        return 0.0

    padded = np.pad(
        second,
        ((4, 4), (4, 4)),
        mode="constant"
    )

    height, width = first.shape
    best = 0.0

    for dy in range(-4, 5):

        for dx in range(-4, 5):

            shifted = padded[
                4 + dy:4 + dy + height,
                4 + dx:4 + dx + width
            ]

            overlap = int(
                np.count_nonzero(first & shifted)
            )

            best = max(
                best,
                2 * overlap / total
            )

    return float(best)


class MoveMessageRecognizer:

    def __init__(self, templates):

        if (
            not isinstance(templates, dict)
            or len(templates) < 2
        ):
            raise ValueError(
                "At least two move classes required"
            )

        self._templates = {}

        for move, masks in sorted(templates.items()):

            if not isinstance(move, str) or not move.strip():
                raise ValueError("Invalid move identifier")

            if (
                not isinstance(masks, (list, tuple))
                or not masks
            ):
                raise ValueError("Missing templates")

            copied = []

            for mask in masks:

                if (
                    not isinstance(mask, np.ndarray)
                    or mask.shape != NORMALIZED_SHAPE
                    or mask.dtype != np.bool_
                    or not mask.any()
                ):
                    raise ValueError("Invalid template")

                copied.append(mask.copy())

            self._templates[move] = tuple(copied)

    def recognize(self, image):

        normalized = extract_normalized_move(image)

        result = {
            "schema_version": 1,
            "method": "normalized_move_message_template",
            "classification": "held",
            "move_candidate": None,
            "score": None,
            "margin": None,
            "scores": [],
            "bounds": None,
            "actor": None,
            "actor_verified": False,
            "move_execution_verified": False,
            "damage_verified": False,
            "recognition_calibrated": False,
            "event_coverage_confirmed": False,
            "formal_event_authorized": False,
            "usable_for_inference": False,
            "diagnostic_only": True,
            "execution_authorized": False,
            "ready_for_execution": False,
            "reasons": []
        }

        if normalized is None:

            result["reasons"].append(
                "no_text_band"
            )

            return result

        result["bounds"] = normalized["bounds"]

        scores = []

        for move, templates in self._templates.items():

            score = max(
                compare_move_masks(
                    normalized["mask"], template
                )
                for template in templates
            )

            scores.append({
                "move": move,
                "score": score
            })

        scores.sort(
            key=lambda row: (
                -row["score"], row["move"]
            )
        )

        best = scores[0]
        margin = best["score"] - scores[1]["score"]

        result["scores"] = scores
        result["score"] = best["score"]
        result["margin"] = margin

        if best["score"] < MIN_SCORE:

            result["reasons"].append(
                "score_below_threshold"
            )

        if margin < MIN_MARGIN:

            result["reasons"].append(
                "insufficient_class_separation"
            )

        if result["reasons"]:
            return result

        result["classification"] = "move_candidate"
        result["move_candidate"] = best["move"]

        result["reasons"].extend([
            "experimental_template_match",
            "recognition_calibration_unverified",
            "actor_identity_unverified",
            "formal_event_generation_disabled"
        ])

        return result