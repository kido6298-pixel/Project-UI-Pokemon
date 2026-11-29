from pathlib import Path
from collections import defaultdict
import re
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES = ROOT / "data/dolphin/battle_pp_templates"

CHAR_THRESHOLD = 0.88
CHAR_MARGIN = 0.10
FULL_THRESHOLD = 0.96

BOXES = {
    1: (270, 475, 480, 514),
    2: (550, 475, 760, 514),
    3: (270, 647, 480, 686),
    4: (550, 647, 760, 686)
}


def extract_mask(image, slot):
    if image.size != (1000, 800):
        raise ValueError("Invalid image size")

    if slot not in BOXES:
        raise ValueError("Invalid slot")

    rgb = np.asarray(
        image.crop(BOXES[slot]).convert("RGB")
    )

    return (
        (rgb.mean(axis=2) >= 170)
        & (rgb.min(axis=2) >= 130)
    )


def extract_characters(mask):
    active = mask.sum(axis=0) >= 2
    runs = []
    start = None

    for x, value in enumerate(
        list(active) + [False]
    ):
        if value and start is None:
            start = x

        elif not value and start is not None:
            if x - start >= 2:
                runs.append((start, x))

            start = None

    characters = []

    for x1, x2 in runs:
        glyph = mask[:, x1:x2]
        ys, xs = np.where(glyph)

        if not len(xs):
            continue

        glyph = glyph[
            ys.min():ys.max()+1,
            xs.min():xs.max()+1
        ]

        h, w = glyph.shape
        scale = min(24 / w, 32 / h)

        width = max(1, round(w * scale))
        height = max(1, round(h * scale))

        resized = Image.fromarray(
            glyph.astype(np.uint8) * 255
        ).resize(
            (width, height),
            Image.Resampling.NEAREST
        )

        canvas = np.zeros((36, 28), dtype=bool)

        x = (28 - width) // 2
        y = (36 - height) // 2

        canvas[
            y:y+height,
            x:x+width
        ] = np.asarray(resized) > 127

        characters.append(canvas)

    return characters


def dice(a, b):
    if a.shape != b.shape:
        return 0.0

    total = int(a.sum()) + int(b.sum())

    if not total:
        return 0.0

    return float(
        2 * np.logical_and(a, b).sum() / total
    )


def load_templates():
    templates = defaultdict(list)

    for path in sorted(TEMPLATES.glob("char_*.png")):
        label = path.stem.split("_")[1]
        label = "/" if label == "slash" else label

        with Image.open(path) as image:
            templates[label].append(
                np.asarray(image.convert("L")) > 127
            )

    if len(templates) < 2:
        raise RuntimeError("PP templates unavailable")

    return templates


def recognize(glyph, templates):
    scores = {
        label: max(
            dice(glyph, template)
            for template in samples
        )
        for label, samples in templates.items()
    }

    ranked = sorted(
        scores,
        key=scores.get,
        reverse=True
    )

    best, second = ranked[:2]
    score = scores[best]
    margin = score - scores[second]

    return {
        "label": best,
        "score": score,
        "margin": margin,
        "valid": (
            score >= CHAR_THRESHOLD
            and margin >= CHAR_MARGIN
        )
    }


def read_battle_pp(image, slot):
    result = {
        "raw": "",
        "pp": None,
        "max_pp": None,
        "valid": False,
        "execution_verified": False,
        "full_score": 0.0
    }

    try:
        mask = extract_mask(image, slot)
        glyphs = extract_characters(mask)

        if not 5 <= len(glyphs) <= 7:
            return result

        templates = load_templates()

        chars = [
            recognize(glyph, templates)
            for glyph in glyphs
        ]

        raw = "".join(
            char["label"] for char in chars
        )

        result["raw"] = raw
        result["min_score"] = min(
            char["score"] for char in chars
        )
        result["min_margin"] = min(
            char["margin"] for char in chars
        )

        if not all(char["valid"] for char in chars):
            return result

        match = re.fullmatch(
            r"PP([0-9]{1,2})/([0-9]{1,2})",
            raw
        )

        if not match:
            return result

        current, maximum = map(int, match.groups())

        if not 0 <= current <= maximum <= 64:
            return result

        if maximum == 0:
            return result

        result.update({
            "pp": current,
            "max_pp": maximum,
            "valid": True
        })

        # Only registered, full-PP states are eligible
        # for execution verification in this version.

        if current != maximum or current == 0:
            return result

        path = TEMPLATES / (
            f"full_{slot}_{current}_{maximum}.png"
        )

        if not path.is_file():
            return result

        with Image.open(path) as template:
            full_score = dice(
                mask,
                np.asarray(template.convert("L")) > 127
            )

        result["full_score"] = full_score

        result["execution_verified"] = (
            full_score >= FULL_THRESHOLD
        )

        return result

    except (ValueError, OSError, RuntimeError, TypeError):
        return result
