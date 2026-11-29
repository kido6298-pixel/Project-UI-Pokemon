
from pathlib import Path
from PIL import Image
import numpy as np

from . import battle_pp_recognition as pp
from . import battle_pp_shape as shape

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES = ROOT / "data/dolphin/battle_pp_execution_templates"

GLYPH_THRESHOLD = 0.90
STRING_THRESHOLD = 0.99


def verify_execution_pp(image,slot,current,maximum):
    result = {
        "verified":False,
        "raw":"",
        "pp":None,
        "max_pp":None,
        "full_score":0.0,
        "min_glyph_score":0.0,
        "reason":"unverified"
    }

    try:
        if type(slot) is not int or slot not in (1,2,3,4):
            return result

        if type(current) is not int or type(maximum) is not int:
            return result

        if not 1 <= current <= maximum <= 64:
            return result

        observed = shape.read_shape_pp(image,slot)

        result.update({
            "raw":observed["raw"],
            "pp":observed["pp"],
            "max_pp":observed["max_pp"]
        })

        if not observed["valid"]:
            result["reason"] = "shape_invalid"
            return result

        if observed["pp"] != current or observed["max_pp"] != maximum:
            result["reason"] = "pp_mismatch"
            return result

        expected = f"PP{current}/{maximum}"

        if observed["raw"] != expected:
            result["reason"] = "text_mismatch"
            return result

        mask = pp.extract_mask(image,slot)
        glyphs = pp.extract_characters(mask)
        templates = shape.load_shape_templates()

        if len(glyphs) != len(expected):
            result["reason"] = "glyph_count"
            return result

        scores = []

        for glyph,label in zip(glyphs,expected):
            if label not in templates:
                result["reason"] = "unknown_glyph"
                return result

            score = max(
                pp.dice(glyph,sample)
                for sample in templates[label]
            )

            scores.append(score)

        result["min_glyph_score"] = min(scores)

        if min(scores) < GLYPH_THRESHOLD:
            result["reason"] = "glyph_mismatch"
            return result

        candidates = [
            TEMPLATES / f"slot_{slot}_{current}_{maximum}.png"
        ]

        if current == maximum:
            candidates.append(
                shape.TEMPLATES /
                f"full_{slot}_{current}_{maximum}.png"
            )

        scores = []

        for path in candidates:
            if not path.is_file():
                continue

            with Image.open(path) as template:
                reference = np.asarray(
                    template.convert("L")
                ) > 127

            scores.append(pp.dice(mask,reference))

        if not scores:
            result["reason"] = "template_missing"
            return result

        result["full_score"] = max(scores)

        if result["full_score"] < (0.96 if current == maximum else STRING_THRESHOLD):
            result["reason"] = "full_mismatch"
            return result

        result["verified"] = True
        result["reason"] = "matched"

        return result

    except (ValueError,OSError,RuntimeError,TypeError,KeyError):
        result["reason"] = "recognition_error"
        return result
