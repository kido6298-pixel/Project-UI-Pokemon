import re
import numpy as np
from PIL import Image

from dolphin_adapter import battle_pp_recognition as pp
from pathlib import Path

TEMPLATES = pp.TEMPLATES.parent / "battle_pp_shape_templates"

def load_shape_templates():
    templates = {}
    for path in sorted(TEMPLATES.glob("char_*.png")):
        label = path.stem.split("_")[1]
        label = "/" if label == "slash" else label
        with Image.open(path) as image:
            templates.setdefault(label,[]).append(
                np.asarray(image.convert("L")) > 127
            )
    return templates


def shape_features(glyph):
    bg = ~np.pad(
        glyph.astype(bool),1,
        constant_values=False
    )

    visited = np.zeros_like(bg)
    h,w = bg.shape
    holes = []

    for y in range(h):
        for x in range(w):
            if not bg[y,x] or visited[y,x]:
                continue

            stack = [(y,x)]
            visited[y,x] = True
            points = []
            edge = False

            while stack:
                cy,cx = stack.pop()
                points.append((cy,cx))

                if (
                    cy in (0,h-1)
                    or cx in (0,w-1)
                ):
                    edge = True

                for dy,dx in (
                    (-1,0),(1,0),(0,-1),(0,1)
                ):
                    ny,nx = cy+dy,cx+dx

                    if (
                        0 <= ny < h
                        and 0 <= nx < w
                        and bg[ny,nx]
                        and not visited[ny,nx]
                    ):
                        visited[ny,nx] = True
                        stack.append((ny,nx))

            if not edge and len(points)>=3:
                coords = np.asarray(points)

                holes.append((
                    len(points),
                    float(coords[:,0].mean()-1)
                ))

    return sorted(
        holes,key=lambda item:item[1]
    )


def shape_candidates(glyph):
    holes = shape_features(glyph)

    if len(holes) == 0:
        return {"/","1","2","3","5"}

    if len(holes) == 1:
        area,y = holes[0]

        if 45 <= area <= 90 and 10 <= y <= 15:
            return {"P"}

        if 110 <= area <= 185 and 15 <= y <= 20:
            return {"0"}

        if 35 <= area <= 55 and 17 <= y <= 20:
            return {"4"}

        if 40 <= area <= 80 and 21 <= y <= 27:
            return {"6"}

    if len(holes) == 2:
        (a1,y1),(a2,y2) = holes

        if (
            35 <= a1 <= 75
            and 35 <= a2 <= 80
            and 8 <= y1 <= 14
            and 21 <= y2 <= 27
        ):
            return {"8"}

    return set()


def recognize_shape(glyph,templates):
    scores = {
        label:max(
            pp.dice(glyph,sample)
            for sample in templates[label]
        )
        for label in shape_candidates(glyph)
        if label in templates
    }

    if not scores:
        return {"label":None,"valid":False}

    ranked = sorted(
        scores,key=scores.get,reverse=True
    )

    best = ranked[0]
    score = scores[best]

    margin = (
        score-scores[ranked[1]]
        if len(ranked)>1 else None
    )

    return {
        "label":best,
        "score":score,
        "margin":margin,
        "valid":(
            score >= pp.CHAR_THRESHOLD
            and (
                margin is None
                or margin >= pp.CHAR_MARGIN
            )
        )
    }


def read_shape_pp(image,slot):
    result = {
        "raw":"",
        "pp":None,
        "max_pp":None,
        "valid":False,
        "full_template_matched":False,
        "full_score":0.0,
        "execution_verified":False,
        "complete_alphabet":False,
        "method":"shape_assisted"
    }

    try:
        mask = pp.extract_mask(image,slot)
        glyphs = pp.extract_characters(mask)

        if not 5 <= len(glyphs) <= 7:
            return result

        templates = load_shape_templates()

        chars = [
            recognize_shape(glyph,templates)
            for glyph in glyphs
        ]

        result["raw"] = "".join(
            char["label"] or "?"
            for char in chars
        )

        if not all(char["valid"] for char in chars):
            return result

        match = re.fullmatch(
            r"PP([0-9]{1,2})/([0-9]{1,2})",
            result["raw"]
        )

        if not match:
            return result

        current,maximum = map(int,match.groups())

        if not 0 <= current <= maximum <= 64:
            return result

        if maximum == 0:
            return result

        result.update({
            "pp":current,
            "max_pp":maximum,
            "valid":True
        })

        if current != maximum or current == 0:
            return result

        path = TEMPLATES / (
            f"full_{slot}_{current}_{maximum}.png"
        )

        if not path.is_file():
            return result

        with Image.open(path) as template:
            score = pp.dice(
                mask,
                np.asarray(
                    template.convert("L")
                )>127
            )

        result["full_score"] = score

        result["full_template_matched"] = (
            score >= pp.FULL_THRESHOLD
        )

        return result

    except (ValueError,OSError,RuntimeError,TypeError):
        return result
