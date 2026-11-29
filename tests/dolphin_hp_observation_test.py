from pathlib import Path
from PIL import Image, ImageDraw
import json

from dolphin_adapter.hp_observation import (
    observe_enemy_hp
)

from dolphin_adapter.hp_recognition import (
    read_enemy_hp,
    ENEMY_BAR,
    FULL_WIDTH,
    HIDDEN_WIDTH
)

x1, y1, x2, y2 = ENEMY_BAR
origin = x1 - HIDDEN_WIDTH

colors = {
    "green": (30, 220, 30),
    "yellow": (230, 190, 30),
    "red": (230, 30, 30)
}

checks = 0


def check(condition, label):
    global checks
    assert condition, label
    checks += 1


def frame(width, color="green"):
    image = Image.new("RGB", (1000, 800))

    if width:
        ImageDraw.Draw(image).rectangle(
            (
                origin,
                y1,
                origin + width - 1,
                y2 - 1
            ),
            fill=colors[color]
        )

    return image


def safety(result):
    return (
        result["usable_for_inference"] is False
        and result["diagnostic_only"] is True
        and result["range_calibrated"] is False
        and result["exact_hp_verified"] is False
        and result["execution_authorized"] is False
        and result["ready_for_execution"] is False
    )


print("\n=== COMPLETE PIXEL SWEEP ===")

for color in colors:
    for width in range(FULL_WIDTH + 1):

        image = frame(width, color)
        result = observe_enemy_hp(image)

        check(safety(result), "safety")

        if width <= HIDDEN_WIDTH:

            check(
                result["quality"] == "low_or_unknown",
                (color, width)
            )

            check(
                result["estimated_percent"] is None,
                "unknown percent"
            )

            check(
                result["diagnostic_percent_range"]
                == [0, 15],
                "low range"
            )

        else:

            check(
                result["quality"] == "contiguous",
                (color, width)
            )

            check(
                result["observed_width_px"] == width,
                "width"
            )

            check(
                result["color"] == color,
                "color"
            )

            lower, upper = (
                result["diagnostic_percent_range"]
            )

            check(
                0 <= lower <= upper <= 100,
                "range"
            )

            check(
                lower <= width / FULL_WIDTH * 100 <= upper,
                "range inclusion"
            )

print("Complete pixel sweep: PASS")

print("\n=== DISCONNECTED NOISE ===")

for width in (40, 80, 120, 160, 200):
    for offset in (2, 5, 10, 20):

        noise_x = origin + width - 1 + offset

        if noise_x >= x2:
            continue

        image = frame(width)

        ImageDraw.Draw(image).rectangle(
            (noise_x, y1, noise_x, y1 + 5),
            fill=colors["green"]
        )

        old = read_enemy_hp(image)
        new = observe_enemy_hp(image)

        check(
            old["hp_percent"]
            > width / FULL_WIDTH * 100,
            "legacy overestimate"
        )

        check(
            new["quality"] == "ambiguous",
            "noise detected"
        )

        check(
            new["estimated_percent"] is None,
            "noise not promoted"
        )

        check(
            noise_x in new["disconnected_columns"],
            "noise location"
        )

        check(safety(new), "noise safety")

print("Disconnected noise: PASS")

print("\n=== INTERNAL GAPS ===")

for width in (60, 100, 150, 227):
    for gap in (1, 2, 3):

        image = frame(width)

        ImageDraw.Draw(image).rectangle(
            (x1 + 5, y1, x1 + 4 + gap, y2 - 1),
            fill=(0, 0, 0)
        )

        result = observe_enemy_hp(image)

        check(
            result["quality"] == "ambiguous",
            "internal gap"
        )

        check(
            result["estimated_percent"] is None,
            "gap not promoted"
        )

print("Internal gaps: PASS")

print("\n=== MIXED COLORS ===")

image = frame(100)

ImageDraw.Draw(image).rectangle(
    (x1 + 10, y1, x1 + 15, y2 - 1),
    fill=colors["yellow"]
)

result = observe_enemy_hp(image)

check(
    result["quality"] == "ambiguous",
    "mixed colors"
)

check(
    result["estimated_percent"] is None,
    "mixed colors not promoted"
)

print("Mixed colors: PASS")

print("\n=== MISSING EDGE LIMITATION ===")

image = frame(100)

ImageDraw.Draw(image).rectangle(
    (
        origin + 95,
        y1,
        origin + 99,
        y2 - 1
    ),
    fill=(0, 0, 0)
)

result = observe_enemy_hp(image)

check(
    result["observed_width_px"] == 95,
    "missing edge remains indistinguishable"
)

check(safety(result), "missing edge safety")

print("Missing edge uncertainty preserved: PASS")

print("\n=== INVALID IMAGE ===")

try:
    observe_enemy_hp(
        Image.new("RGB", (500, 400))
    )
except ValueError:
    checks += 1
else:
    raise AssertionError("Invalid image accepted")

print("Invalid image rejection: PASS")

print("\n=== SAVED FIXTURES ===")

root = Path("data/dolphin/screens")

for name in (
    "20261128_153529.png",
    "20261128_153827.png",
    "20261128_154746.png"
):

    with Image.open(root / name) as image:

        original = image.tobytes()

        legacy_before = read_enemy_hp(image)
        first = observe_enemy_hp(image)
        second = observe_enemy_hp(image)
        legacy_after = read_enemy_hp(image)

        check(
            first == second,
            "deterministic observation"
        )

        check(
            legacy_before == legacy_after,
            "legacy unchanged"
        )

        check(
            image.tobytes() == original,
            "image unchanged"
        )

        check(safety(first), "fixture safety")

        print(json.dumps({
            "file": name,
            "legacy": legacy_before,
            "observation": first
        }))

print("\n=== FINAL VALIDATION ===")
print("Assertions:", checks)
print("Pixel sweep: PASS")
print("Disconnected noise: PASS")
print("Internal gaps: PASS")
print("Mixed colors: PASS")
print("Missing edge uncertainty: PRESERVED")
print("Saved fixtures: 3/3 PASS")
print("Deterministic observation: PASS")
print("Legacy recognition: UNCHANGED")
print("Production calibration: UNVERIFIED")
print("Inference authorization: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-007-2-B TEST: PASS")
