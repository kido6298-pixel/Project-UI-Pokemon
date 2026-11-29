
from pathlib import Path
from PIL import Image
import numpy as np

from dolphin_adapter.battle_recognition import recognize_battle_screen
from dolphin_adapter.switch_recognition import recognize_switch_selection
from dolphin_adapter.switch_hp_recognition import read_switch_hp

ROOT = Path(__file__).resolve().parents[1]
TEMPLATES = ROOT / "data/dolphin/switch_party_templates"

NAME_THRESHOLD = 0.90
PORTRAIT_THRESHOLD = 0.95
FAINTED_RED_MIN = 0.40
FAINTED_GREEN_MAX = 0.02
HEALTHY_RED_MAX = 0.02
FULL_GREEN_MIN = 0.95

BOXES = {
    1: {
        "name": (178,175,355,208),
        "portrait": (100,180,155,245),
        "status": (180,250,248,280),
        "bar": (185,216,370,236)
    },
    2: {
        "name": (555,215,730,248),
        "portrait": (475,220,530,285),
        "status": (555,290,590,320),
        "bar": (560,256,745,276)
    },
    3: {
        "name": (178,355,355,388),
        "portrait": (100,360,155,425),
        "status": (180,430,215,460),
        "bar": (185,396,370,416)
    }
}

def region(image, slot, key):
    return np.asarray(
        image.convert("RGB").crop(BOXES[slot][key]),
        dtype=np.int16
    )

def name_mask(image, slot):
    rgb = region(image, slot, "name")

    return (
        (rgb.mean(axis=2) >= 170)
        & (rgb.min(axis=2) >= 130)
    )

def portrait(image, slot):
    return region(image, slot, "portrait")

def dice(a, b):
    if a.shape != b.shape:
        return 0.0

    total = int(a.sum()) + int(b.sum())

    return (
        2 * int((a & b).sum()) / total
        if total else 0.0
    )

def portrait_score(a, b):
    if a.shape != b.shape:
        return 0.0

    return 1.0 - float(
        np.abs(a.astype(np.int16)
               - b.astype(np.int16)).mean()
    ) / 255.0

def color_ratio(image, slot, key, color):
    rgb = region(image, slot, key)
    r, g, b = rgb[:,:,0], rgb[:,:,1], rgb[:,:,2]

    if color == "red":
        mask = (
            (r >= 130)
            & (r-g >= 40)
            & (r-b >= 40)
        )
    elif color == "green":
        mask = (
            (g >= 130)
            & (g-r >= 40)
            & (g-b >= 40)
        )
    else:
        raise ValueError("Unknown color")

    return float(mask.mean())

def read_switch_party(image, expected_party,
                      directory=None):

    result = {
        "screen": None,
        "cursor": None,
        "party": [],
        "verified": False,
        "forced_switch": False,
        "available_slots": [],
        "execution_authorized": False
    }

    if image.size != (1000, 800):
        return result

    screen = recognize_battle_screen(image)["screen"]
    result["screen"] = screen

    if screen != "battle_switch":
        return result

    if not isinstance(expected_party, dict):
        return result

    if set(expected_party) != {1,2,3}:
        return result

    directory = Path(
        directory if directory is not None
        else TEMPLATES
    )

    cursor = recognize_switch_selection(
        image
    )["selected_slot"]

    result["cursor"] = cursor

    if cursor not in (1,2,3):
        return result

    for slot in (1,2,3):
        species, maximum = expected_party[slot]

        if (
            not isinstance(species, str)
            or not species.isascii()
            or not species.isalpha()
            or type(maximum) is not int
            or not 1 <= maximum <= 362
        ):
            return result

        hp = read_switch_hp(image, slot)

        name_path = directory / (
            f"{slot}_{species}_name.png"
        )

        portrait_path = directory / (
            f"{slot}_{species}_portrait.png"
        )

        if not name_path.is_file():
            return result

        if not portrait_path.is_file():
            return result

        with Image.open(name_path) as template:
            ns = dice(
                name_mask(image, slot),
                np.asarray(template.convert("L")) > 0
            )

        with Image.open(portrait_path) as template:
            ps = portrait_score(
                portrait(image, slot),
                np.asarray(
                    template.convert("RGB"),
                    dtype=np.int16
                )
            )

        red = color_ratio(image, slot, "status", "red")
        green = color_ratio(image, slot, "bar", "green")

        identity_verified = (
            ns >= NAME_THRESHOLD
            and ps >= PORTRAIT_THRESHOLD
        )

        hp_verified = (
            hp["valid"]
            and hp["max_hp"] == maximum
        )

        current = hp["current_hp"]

        fainted = (
            hp_verified
            and current == 0
            and red >= FAINTED_RED_MIN
            and green <= FAINTED_GREEN_MAX
        )

        healthy = (
            hp_verified
            and current == maximum
            and red <= HEALTHY_RED_MAX
            and green >= FULL_GREEN_MIN
        )

        verified = (
            identity_verified
            and hp_verified
            and (fainted or healthy)
        )

        result["party"].append({
            "slot": slot,
            "species": species if identity_verified else None,
            "current_hp": current,
            "max_hp": hp["max_hp"],
            "name_score": ns,
            "portrait_score": ps,
            "red_ratio": red,
            "green_ratio": green,
            "identity_verified": identity_verified,
            "hp_verified": hp_verified,
            "fainted": bool(fainted),
            "available": bool(verified and healthy),
            "verified": bool(verified)
        })

    result["verified"] = (
        len(result["party"]) == 3
        and all(p["verified"] for p in result["party"])
    )

    if result["verified"]:
        result["available_slots"] = [
            p["slot"]
            for p in result["party"]
            if p["available"]
        ]

    # The party screen alone cannot prove forced switching.
    # The active Pokemon and previous action must be reconciled.
    return result
