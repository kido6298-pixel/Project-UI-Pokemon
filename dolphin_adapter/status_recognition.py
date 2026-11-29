from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

TEMPLATES = ROOT / "data/dolphin/status_templates"

ENEMY_BOX = (638,90,707,118)

COMBINED_THRESHOLD = 0.90
ORANGE_THRESHOLD = 0.90
WHITE_THRESHOLD = 0.85

def extract_masks(image):
    rgb = np.asarray(
        image.convert("RGB"),
        dtype=np.int16
    )

    r,g,b = rgb.transpose(2,0,1)

    orange = (
        (r >= 150)
        & (g >= 75)
        & (r-g >= 20)
        & (g-b >= 20)
    )

    white = (
        (r >= 180)
        & (g >= 180)
        & (b >= 180)
        & (rgb.max(axis=2)-rgb.min(axis=2) <= 65)
    )

    return orange,white

def dice(a,b):
    total = int(a.sum()+b.sum())

    if total == 0:
        return 0.0

    return float(
        2*np.logical_and(a,b).sum()/total
    )

def recognize_status(image,side,screen=None):
    result = {
        "side":side,
        "status":"unknown",
        "verified":False,
        "orange_score":0.0,
        "white_score":0.0,
        "score":0.0,
        "reason":"unverified"
    }

    if side not in ("own","enemy"):
        result["reason"] = "invalid_side"
        return result

    if image.size != (1000,800):
        result["reason"] = "invalid_image_size"
        return result

    if screen not in (
        "battle_command","battle_move"
    ):
        result["reason"] = "unsupported_screen"
        return result

    if side == "own":
        result["reason"] = "own_region_unregistered"
        return result

    path = TEMPLATES / "enemy_brn.png"

    if not path.exists():
        result["reason"] = "template_missing"
        return result

    with Image.open(path) as reference:
        expected = extract_masks(reference)

    actual = extract_masks(
        image.crop(ENEMY_BOX)
    )

    orange = dice(expected[0],actual[0])
    white = dice(expected[1],actual[1])
    score = (orange+white)/2

    result.update({
        "orange_score":round(orange,4),
        "white_score":round(white,4),
        "score":round(score,4)
    })

    if (
        orange >= ORANGE_THRESHOLD
        and white >= WHITE_THRESHOLD
        and score >= COMBINED_THRESHOLD
    ):
        result.update({
            "status":"brn",
            "verified":True,
            "reason":"matched"
        })
    else:
        result["reason"] = "no_registered_match"

    return result
