from pathlib import Path
from collections import deque
import re
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES = ROOT / "data/dolphin/battle_move_identity_v2"
THRESHOLD = 0.90

BOXES = {
    1: (240, 387, 489, 431),
    2: (520, 387, 769, 431),
    3: (240, 560, 489, 604),
    4: (520, 560, 769, 604)
}


def move_key(move):
    if not isinstance(move, str):
        raise ValueError("Invalid move name")

    if not re.fullmatch(r"[A-Za-z0-9 -]+", move):
        raise ValueError("Invalid move name")

    key = re.sub(r"[^a-z0-9]", "", move.lower())

    if not key:
        raise ValueError("Empty move name")

    return key


def template_path(slot, move):
    if slot not in BOXES:
        raise ValueError("Invalid move slot")

    return TEMPLATES / f"{move_key(move)}_{slot}.png"


def move_mask(image, slot):
    if slot not in BOXES:
        raise ValueError("Invalid move slot")

    if image.size != (1000, 800):
        raise ValueError("Invalid normalized image size")

    rgb = np.asarray(
        image.crop(BOXES[slot]).convert("RGB")
    )

    mask = (
        (np.mean(rgb, axis=2) >= 170) &
        (np.min(rgb, axis=2) >= 130)
    )

    h, w = mask.shape
    queue = deque()

    for x in range(w):
        if mask[0, x]:
            mask[0, x] = False
            queue.append((x, 0))

    while queue:
        x, y = queue.popleft()

        for nx, ny in (
            (x-1, y), (x+1, y),
            (x, y-1), (x, y+1)
        ):
            if (
                0 <= nx < w and
                0 <= ny < h and
                mask[ny, nx]
            ):
                mask[ny, nx] = False
                queue.append((nx, ny))

    return Image.fromarray(
        mask.astype(np.uint8) * 255
    )


def compare_masks(current, template):
    if current.size != template.size:
        return 0.0

    a = np.asarray(current.convert("L")) > 127
    b = np.asarray(template.convert("L")) > 127

    if not a.any() or not b.any():
        return 0.0

    total = int(a.sum()) + int(b.sum())
    common = int(np.logical_and(a, b).sum())

    return float(2 * common / total)


def register_move(image, slot, move):
    path = template_path(slot, move)
    mask = move_mask(image, slot)

    if not mask.getbbox():
        raise ValueError("Empty move mask")

    TEMPLATES.mkdir(parents=True, exist_ok=True)

    if path.exists():
        raise FileExistsError(path)

    mask.save(path)


def verify_move(image, slot, move):
    try:
        current = move_mask(image, slot)
        path = template_path(slot, move)

        if not path.is_file():
            return {
                "verified": False,
                "score": 0.0,
                "reason": "Template not registered"
            }

        with Image.open(path) as template:
            score = compare_masks(current, template)

        return {
            "verified": score >= THRESHOLD,
            "score": score
        }

    except (ValueError, TypeError, OSError) as exc:
        return {
            "verified": False,
            "score": 0.0,
            "reason": str(exc)
        }
