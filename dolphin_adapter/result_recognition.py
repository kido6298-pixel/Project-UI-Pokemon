
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES = ROOT / "data/dolphin/result_templates"

THRESHOLD = 0.80
MARGIN = 0.15

BOXES = {
    "battle_loss": (100,170,900,290),
    "battle_end": (280,305,720,350)
}

def extract_mask(image,kind):
    rgb = np.asarray(
        image.convert("RGB").crop(BOXES[kind]),
        dtype=np.int16
    )

    r,g,b = (
        rgb[:,:,0],
        rgb[:,:,1],
        rgb[:,:,2]
    )

    if kind == "battle_loss":
        return (
            (b >= 150)
            & (g >= 100)
            & (b-r >= 45)
            & (g-r >= 25)
        )

    return (
        (rgb.min(axis=2) >= 180)
        & (
            rgb.max(axis=2)
            - rgb.min(axis=2) <= 45
        )
    )

def dice(a,b):
    total = int(a.sum()+b.sum())

    if total == 0:
        return 0.0

    return float(
        2*np.logical_and(a,b).sum()/total
    )

def recognize_result(image):
    result = {
        "screen":"unknown",
        "outcome":"unknown",
        "verified":False,
        "battle_finished":False,
        "scores":{},
        "execution_authorized":False
    }

    if image.size != (1000,800):
        return result

    scores = {}

    for kind in BOXES:
        current = extract_mask(image,kind)
        values = []

        for path in sorted(
            TEMPLATES.glob(kind+"_*.png")
        ):
            with Image.open(path) as template:
                reference = (
                    np.asarray(
                        template.convert("L")
                    ) > 127
                )

            if reference.shape != current.shape:
                continue

            values.append(dice(current,reference))

        scores[kind] = max(values,default=0.0)

    result["scores"] = {
        k:round(v,6)
        for k,v in scores.items()
    }

    ranked = sorted(
        scores.items(),
        key=lambda item:item[1],
        reverse=True
    )

    kind,score = ranked[0]
    second = ranked[1][1]

    if score < THRESHOLD:
        return result

    if score-second < MARGIN:
        return result

    result["screen"] = kind
    result["verified"] = True
    result["battle_finished"] = True

    if kind == "battle_loss":
        result["outcome"] = "loss"

    return result
