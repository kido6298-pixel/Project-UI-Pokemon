from pathlib import Path
from copy import deepcopy
from PIL import Image, ImageDraw
from math import floor, ceil
import json

from dolphin_adapter.hp_observation import (
    observe_enemy_hp
)

from dolphin_adapter.hp_recognition import (
    ENEMY_BAR,
    FULL_WIDTH,
    HIDDEN_WIDTH
)

from dolphin_adapter.hp_candidate_resolution import (
    resolve_hp_candidates,
    resolve_multiple_max_hp
)

checks = 0


def check(condition, label):
    global checks
    assert condition, label
    checks += 1


def observation(lower, upper, quality="contiguous"):
    return {
        "quality": quality,
        "diagnostic_percent_range": [
            lower,
            upper
        ]
    }


def safety(result):
    return (
        result["usable_for_inference"] is False
        and result["diagnostic_only"] is True
        and result["formal_elimination_authorized"]
        is False
        and result["execution_authorized"] is False
        and result["ready_for_execution"] is False
    )


print("\n=== BASIC INTEGER RESOLUTION ===")

cases = [
    (200, 30, 32, [60, 61, 62, 63, 64]),
    (100, 50, 50, [50]),
    (100, 0, 0, [0]),
    (100, 100, 100, [100]),
    (200, 0, 1, [0, 1, 2]),
    (100, 30.1, 30.9, []),
    (200, 99.5, 100, [199, 200])
]

for maximum, lower, upper, expected in cases:

    result = resolve_hp_candidates(
        observation(lower, upper),
        maximum
    )

    check(
        result["diagnostic_candidates"] == expected,
        (maximum, lower, upper)
    )

    check(
        result["diagnostic_unique"]
        == (len(expected) == 1),
        "unique candidate"
    )

    check(
        result["exact_hp_verified"] is False,
        "unique is not exact"
    )

    check(
        result["formal_candidate_count"]
        == maximum + 1,
        "formal candidates preserved"
    )

    check(safety(result), "safety")

print("Basic integer resolution: PASS")

print("\n=== LOW HP AND UNKNOWN ===")

result = resolve_hp_candidates(
    observation(0, 15, "low_or_unknown"),
    200
)

check(
    result["diagnostic_candidates"]
    == list(range(31)),
    "low HP candidates"
)

check(
    "zero_hp_not_verified" in result["reasons"],
    "zero HP uncertainty"
)

for quality in (
    "ambiguous",
    "unknown",
    None
):
    result = resolve_hp_candidates(
        {"quality": quality},
        200
    )

    check(
        result["diagnostic_candidates"] == [],
        "unknown observation"
    )

    check(
        result["formal_candidate_count"] == 201,
        "unknown formal preservation"
    )

    check(safety(result), "unknown safety")

print("Low HP and unknown: PASS")

print("\n=== MULTIPLE MAXIMUM HP VALUES ===")

original = observation(30, 32)
before = deepcopy(original)

result = resolve_multiple_max_hp(
    original,
    [207, 174, 200, 174, 184]
)

check(
    result["maximum_hp_candidates"]
    == [174, 184, 200, 207],
    "maximum HP normalization"
)

check(
    result["formal_pair_count"]
    == 175 + 185 + 201 + 208,
    "formal pair count"
)

check(
    result["diagnostic_pair_count"] == sum(
        len(row["diagnostic_candidates"])
        for row in result["results"]
    ),
    "diagnostic pair count"
)

check(original == before, "input preserved")
check(safety(result), "multiple safety")

check(
    result == resolve_multiple_max_hp(
        original,
        [184, 200, 207, 174]
    ),
    "deterministic ordering"
)

print(json.dumps(result, indent=2))

print("\n=== HYPOTHETICAL RENDERER SWEEP ===")

maxima = [
    100, 150, 174, 184,
    200, 207, 250, 300,
    362, 714
]

sweep = 0

for maximum in maxima:

    for hp in range(maximum + 1):

        exact = 100 * hp / maximum

        for quantize in (floor, round, ceil):

            width = quantize(
                hp * FULL_WIDTH / maximum
            )

            if width <= HIDDEN_WIDTH:
                obs = observation(
                    0, 15, "low_or_unknown"
                )
            else:
                obs = observation(
                    max(
                        0,
                        (width - 1)
                        / FULL_WIDTH * 100
                    ),
                    min(
                        100,
                        (width + 1)
                        / FULL_WIDTH * 100
                    )
                )

            result = resolve_hp_candidates(
                obs,
                maximum
            )

            # The legacy low-HP range is not
            # guaranteed to contain every hypothetical
            # floor-rendered HP value.
            lower, upper = obs[
                "diagnostic_percent_range"
            ]

            if lower - 1e-9 <= exact <= upper + 1e-9:
                check(
                    hp in result[
                        "diagnostic_candidates"
                    ],
                    (
                        maximum,
                        hp,
                        width
                    )
                )

            check(
                result["formal_candidate_count"]
                == maximum + 1,
                "formal preservation"
            )

            check(safety(result), "sweep safety")

            sweep += 1

print("Hypothetical combinations:", sweep)

print("\n=== INVALID INPUT ===")

invalid = [
    (observation(0, 100), 0),
    (observation(0, 100), -1),
    (observation(0, 100), True),
    (observation(0, 100), 100.0),
    (observation(0, 100), 715),
    (observation(-1, 100), 200),
    (observation(50, 40), 200),
    (observation(0, 101), 200),
    (observation(float("nan"), 100), 200),
    (observation(0, float("inf")), 200),
    (observation("0", 100), 200),
    (None, 200)
]

for obs, maximum in invalid:
    try:
        resolve_hp_candidates(obs, maximum)
    except ValueError:
        checks += 1
    else:
        raise AssertionError(
            "Invalid input accepted"
        )

print("Invalid input rejection: PASS")

print("\n=== REAL IMAGE INTEGRATION ===")

root = Path("data/dolphin/screens")

for name in (
    "20261128_153529.png",
    "20261128_153827.png",
    "20261128_154746.png"
):
    with Image.open(root / name) as image:
        obs = observe_enemy_hp(image)

    before = deepcopy(obs)

    result = resolve_multiple_max_hp(
        obs,
        [150, 174, 184, 200, 207, 250]
    )

    check(safety(result), "fixture safety")
    check(obs == before, "observation preserved")

    check(
        result == resolve_multiple_max_hp(
            obs,
            [150, 174, 184, 200, 207, 250]
        ),
        "fixture deterministic"
    )

    print(json.dumps({
        "file": name,
        "quality": obs["quality"],
        "range": obs[
            "diagnostic_percent_range"
        ],
        "diagnostic_pair_count": result[
            "diagnostic_pair_count"
        ],
        "formal_pair_count": result[
            "formal_pair_count"
        ]
    }))

print("\n=== FINAL VALIDATION ===")
print("Assertions:", checks)
print("Hypothetical renderer combinations:", sweep)
print("Integer HP resolution: PASS")
print("Multiple maximum HP resolution: PASS")
print("Low HP uncertainty: PRESERVED")
print("Invalid input rejection: PASS")
print("Real image integration: 3/3 PASS")
print("Formal candidates: PRESERVED")
print("Unique candidate promotion: DISABLED")
print("Actual renderer calibration: UNVERIFIED")
print("Inference authorization: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-007-3-A TEST: PASS")
