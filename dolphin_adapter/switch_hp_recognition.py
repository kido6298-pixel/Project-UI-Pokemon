
from pathlib import Path
from collections import defaultdict
from PIL import Image
import numpy as np
import re

from dolphin_adapter.battle_recognition import (
    recognize_battle_screen
)

ROOT = Path(__file__).resolve().parents[1]
TEMPLATES = ROOT / "data/dolphin/switch_hp_templates"

CHAR_THRESHOLD = 0.92
CHAR_MARGIN = 0.15

BOXES = {
    1: (275, 247, 379, 285),
    2: (620, 287, 756, 326),
    3: (244, 428, 380, 467)
}

def normalize(mask):
    ys, xs = np.where(mask)

    if not len(xs):
        raise ValueError("Empty glyph")

    tight = mask[
        ys.min():ys.max()+1,
        xs.min():xs.max()+1
    ]

    image = Image.fromarray(
        tight.astype(np.uint8) * 255
    )

    scale = min(
        24 / image.width,
        32 / image.height
    )

    size = (
        max(1, round(image.width * scale)),
        max(1, round(image.height * scale))
    )

    image = image.resize(
        size, Image.Resampling.NEAREST
    )

    canvas = Image.new("L", (28, 36))

    canvas.paste(image, (
        (28 - size[0]) // 2,
        (36 - size[1]) // 2
    ))

    return np.asarray(canvas) > 0

def extract(image, slot):
    if slot not in BOXES:
        return []

    if image.size != (1000, 800):
        return []

    rgb = np.asarray(
        image.convert("RGB").crop(BOXES[slot]),
        dtype=np.int16
    )

    mask = (
        (rgb.mean(axis=2) >= 150)
        & (rgb.min(axis=2) >= 110)
    )

    active = mask.sum(axis=0) >= 1

    runs = []
    start = None

    for x, value in enumerate(
        list(active) + [False]
    ):
        if value and start is None:
            start = x

        elif not value and start is not None:
            runs.append((start, x))
            start = None

    return [
        normalize(mask[:, left:right])
        for left, right in runs
    ]

def dice(a, b):
    total = int(a.sum()) + int(b.sum())

    return (
        2 * int((a & b).sum()) / total
        if total else 0.0
    )

def load_templates(directory=None):
    directory = Path(
        directory if directory is not None
        else TEMPLATES
    )

    templates = defaultdict(list)

    for path in sorted(directory.glob("*.png")):
        label = path.stem.split("_")[0]

        if label == "slash":
            label = "/"

        if label not in "0123456789/":
            continue

        with Image.open(path) as image:
            if image.size != (28, 36):
                continue

            templates[label].append(
                np.asarray(image.convert("L")) > 0
            )

    return templates

def recognize(glyph, templates):
    scores = sorted(
        (
            (
                label,
                max(dice(glyph, t) for t in items)
            )
            for label, items in templates.items()
            if items
        ),
        key=lambda item: item[1],
        reverse=True
    )

    if len(scores) < 2:
        return "?", 0.0, 0.0

    label, score = scores[0]
    margin = score - scores[1][1]

    if (
        score < CHAR_THRESHOLD
        or margin < CHAR_MARGIN
    ):
        label = "?"

    return label, score, margin

def read_switch_hp(image, slot, templates=None):
    result = {
        "slot": slot,
        "raw": "",
        "current_hp": None,
        "max_hp": None,
        "valid": False,
        "fainted": None,
        "execution_verified": False,
        "complete_alphabet": False
    }

    if type(slot) is not int or slot not in BOXES:
        return result

    if image.size != (1000, 800):
        return result

    screen = recognize_battle_screen(image)

    if screen["screen"] != "battle_switch":
        return result

    if templates is None:
        templates = load_templates()

    result["complete_alphabet"] = all(
        label in templates
        for label in "0123456789/"
    )

    glyphs = extract(image, slot)

    if not 3 <= len(glyphs) <= 7:
        return result

    recognized = [
        recognize(glyph, templates)
        for glyph in glyphs
    ]

    raw = "".join(r[0] for r in recognized)

    result["raw"] = raw
    result["min_score"] = min(
        r[1] for r in recognized
    )
    result["min_margin"] = min(
        r[2] for r in recognized
    )

    match = re.fullmatch(
        r"(0|[1-9][0-9]{0,2})/([1-9][0-9]{0,2})",
        raw
    )

    if not match:
        return result

    current, maximum = map(int, match.groups())

    if not 0 <= current <= maximum <= 362:
        return result

    result.update({
        "current_hp": current,
        "max_hp": maximum,
        "valid": True,
        "fainted": current == 0
    })

    # Recognition alone does not authorize switching.
    return result
