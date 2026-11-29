from pathlib import Path
from PIL import Image, ImageChops

from dolphin_adapter.switch_confirmation import recognize_confirmation

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES = ROOT / "data/dolphin/switch_identity"

BOXES = {
    "name": (195, 112, 385, 155),
    "portrait": (94, 100, 160, 165)
}


def identity_mask(image, key):
    region = image.crop(BOXES[key]).convert("RGB")

    if key == "name":
        mask = Image.new("L", region.size)

        mask.putdata([
            255 if min(r, g, b) >= 180
            and max(r, g, b) - min(r, g, b) <= 65
            else 0
            for r, g, b in region.get_flattened_data()
        ])

        return mask

    return region


def similarity(a, b):
    if a.mode == "L":
        common = ImageChops.multiply(a, b).histogram()[255]
        total = a.histogram()[255] + b.histogram()[255]
        return 2 * common / total if total else 0

    difference = ImageChops.difference(a, b)
    histogram = difference.histogram()

    error = sum(
        (i % 256) * count
        for i, count in enumerate(histogram)
    )

    return 1 - error / (a.width * a.height * 3 * 255)


def register_identity(image, species):
    TEMPLATES.mkdir(parents=True, exist_ok=True)

    for key in BOXES:
        identity_mask(image, key).save(
            TEMPLATES / f"{species}_{key}.png"
        )


def verify_identity(image, species):
    if recognize_confirmation(image)["screen"] != "switch_confirm":
        return {"verified": False, "scores": {}}

    scores = {}

    for key in BOXES:
        current = identity_mask(image, key)

        with Image.open(
            TEMPLATES / f"{species}_{key}.png"
        ) as template:
            scores[key] = similarity(
                current, template.convert(current.mode)
            )

    return {
        "verified": (
            scores["name"] >= 0.90
            and scores["portrait"] >= 0.95
        ),
        "scores": scores
    }
