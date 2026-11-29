from copy import deepcopy
from pathlib import Path
from PIL import Image

from dolphin_adapter.hp_observation import (
    observe_enemy_hp
)

from dolphin_adapter.hp_observation_timeline import (
    compare_hp_observations,
    HPObservationTimeline
)

checks = 0


def check(condition, label):
    global checks
    assert condition, label
    checks += 1


def record(sequence, bounds, **changes):

    result = {
        "battle_id": "synthetic-battle",
        "subject_id": "enemy-slot-1",
        "species": "Suicune",
        "appearance_id": 1,
        "sequence": sequence,
        "continuity_confirmed": True,
        "observation": {
            "quality": "contiguous",
            "diagnostic_percent_range": bounds
        }
    }

    result.update(changes)
    return result


def safety(result):

    return (
        result["usable_for_inference"] is False
        and result["diagnostic_only"] is True
        and result["execution_authorized"] is False
        and result["ready_for_execution"] is False
    )


print("\n=== DIRECTION CLASSIFICATION ===")

cases = [
    ([95, 100], [60, 62], "decrease", [-40, -33]),
    ([30, 32], [50, 52], "increase", [18, 22]),
    ([30, 32], [31, 33], "overlapping_ranges", [-1, 3]),
    ([30, 32], [30, 32], "same_observed_range", [-2, 2]),
    ([30, 32], [32, 34], "overlapping_ranges", [0, 4]),
    ([100, 100], [0, 0], "decrease", [-100, -100]),
    ([0, 0], [100, 100], "increase", [100, 100])
]

for before, after, expected, delta in cases:

    result = compare_hp_observations(
        record(1, before),
        record(2, after)
    )

    check(
        result["classification"] == expected,
        expected
    )

    check(
        result["delta_percentage_points"] == delta,
        "delta range"
    )

    check(
        result["cause"] == "unknown",
        "cause remains unknown"
    )

    check(
        result["direction_verified"] is False,
        "direction not promoted"
    )

    check(
        result["actual_hp_change_verified"] is False,
        "actual change not promoted"
    )

    check(safety(result), "transition safety")

print("Direction classification: PASS")

print("\n=== IDENTITY AND CONTINUITY ===")

for field, value in (
    ("battle_id", "other-battle"),
    ("subject_id", "enemy-slot-2"),
    ("species", "Zapdos"),
    ("appearance_id", 2)
):

    result = compare_hp_observations(
        record(1, [90, 100]),
        record(2, [30, 40], **{field: value})
    )

    check(
        result["classification"] == "not_comparable",
        field
    )

    check(
        result["delta_percentage_points"] is None,
        "no cross-identity delta"
    )

    check(safety(result), "identity safety")

result = compare_hp_observations(
    record(1, [90, 100]),
    record(
        2,
        [30, 40],
        continuity_confirmed=False
    )
)

check(
    result["classification"] == "held",
    "unconfirmed continuity"
)

check(
    "continuity_unconfirmed" in result["reasons"],
    "continuity reason"
)

result = compare_hp_observations(
    record(1, [90, 100]),
    record(3, [30, 40])
)

check(
    result["classification"] == "held",
    "sequence gap"
)

check(
    "observation_sequence_gap" in result["reasons"],
    "gap reason"
)

print("Identity and continuity: PASS")

print("\n=== UNKNOWN AND LOW HP ===")

result = compare_hp_observations(
    record(1, [90, 100]),
    record(
        2,
        None,
        observation={"quality": "ambiguous"}
    )
)

check(
    result["classification"] == "held",
    "ambiguous observation"
)

check(
    result["delta_percentage_points"] is None,
    "ambiguous delta"
)

result = compare_hp_observations(
    record(1, [90, 100]),
    record(
        2,
        None,
        observation={
            "quality": "low_or_unknown",
            "diagnostic_percent_range": [0, 15]
        }
    )
)

check(
    result["classification"] == "decrease",
    "diagnostic low HP decrease"
)

check(
    result["actual_hp_change_verified"] is False,
    "low HP uncertainty preserved"
)

check(safety(result), "low HP safety")

print("Unknown and low HP: PASS")

print("\n=== TIMELINE MANAGEMENT ===")

timeline = HPObservationTimeline(max_records=3)

first = record(1, [95, 100])
original = deepcopy(first)

check(
    timeline.append(first) is None,
    "first observation"
)

check(first == original, "input preserved")

first["observation"][
    "diagnostic_percent_range"
][0] = 0

check(
    timeline.snapshot()["records"][0] == original,
    "stored record isolated"
)

for sequence, bounds in (
    (2, [60, 62]),
    (3, [60, 62]),
    (4, [80, 82])
):

    result = timeline.append(
        record(sequence, bounds)
    )

    check(safety(result), "timeline safety")

snapshot = timeline.snapshot()

check(snapshot["record_count"] == 3, "record limit")

check(
    snapshot["transition_count"] == 2,
    "transition limit"
)

check(
    [
        row["sequence"]
        for row in snapshot["records"]
    ] == [2, 3, 4],
    "retained sequences"
)

check(
    [
        row["classification"]
        for row in snapshot["transitions"]
    ] == [
        "same_observed_range",
        "increase"
    ],
    "retained transitions"
)

check(safety(snapshot), "snapshot safety")

snapshot["records"].clear()

check(
    timeline.snapshot()["record_count"] == 3,
    "snapshot isolation"
)

before = timeline.snapshot()

try:
    timeline.append(record(4, [20, 30]))
except ValueError:
    checks += 1
else:
    raise AssertionError("Duplicate sequence accepted")

check(
    timeline.snapshot() == before,
    "failed append is atomic"
)

print("Timeline management: PASS")

print("\n=== NO BRIDGING UNKNOWN OBSERVATIONS ===")

timeline = HPObservationTimeline()

timeline.append(record(1, [95, 100]))

timeline.append(
    record(
        2,
        None,
        observation={"quality": "ambiguous"}
    )
)

result = timeline.append(
    record(3, [30, 32])
)

check(
    result["classification"] == "held",
    "unknown observation not bypassed"
)

check(
    result["previous_sequence"] == 2,
    "immediate predecessor retained"
)

print("Unknown observation bridging blocked: PASS")

print("\n=== INVALID INPUT ===")

invalid = [
    record(-1, [0, 100]),
    record(True, [0, 100]),
    record(1, [-1, 100]),
    record(1, [30, 20]),
    record(1, [0, 101]),
    record(1, [float("nan"), 100]),
    record(1, [0, float("inf")]),
    record(1, [0, 100], species=""),
    record(1, [0, 100], battle_id=""),
    record(1, [0, 100], subject_id=None),
    record(1, [0, 100], appearance_id=-1),
    record(1, [0, 100], continuity_confirmed=1)
]

for row in invalid:

    timeline = HPObservationTimeline()

    try:
        timeline.append(row)
    except ValueError:
        checks += 1
    else:
        raise AssertionError(
            "Invalid observation accepted"
        )

    check(
        timeline.snapshot()["record_count"] == 0,
        "invalid append preserved state"
    )

print("Invalid input rejection: PASS")

print("\n=== REAL IMAGE INTEGRATION ===")

root = Path("data/dolphin/screens")

timeline = HPObservationTimeline()

for sequence, name in enumerate((
    "20261128_153529.png",
    "20261128_153827.png",
    "20261128_154746.png"
), start=1):

    with Image.open(root / name) as image:
        observation = observe_enemy_hp(image)

    result = timeline.append(
        record(
            sequence,
            None,
            observation=observation,
            continuity_confirmed=False
        )
    )

    if result is not None:

        check(
            result["classification"] == "held",
            "real continuity not assumed"
        )

        check(safety(result), "real image safety")

check(
    timeline.snapshot()["record_count"] == 3,
    "real observations stored"
)

print("Real image integration: PASS")

print("\n=== DETERMINISTIC RECONSTRUCTION ===")

records = [
    record(1, [95, 100]),
    record(2, [60, 62]),
    record(3, [60, 62]),
    record(4, [80, 82])
]

first = HPObservationTimeline()
second = HPObservationTimeline()

for row in records:
    first.append(row)
    second.append(row)

check(
    first.snapshot() == second.snapshot(),
    "deterministic reconstruction"
)

print("\n=== FINAL VALIDATION ===")
print("Assertions:", checks)
print("Direction classification: PASS")
print("Identity separation: PASS")
print("Continuity protection: PASS")
print("Sequence gap protection: PASS")
print("Unknown observation bridging: BLOCKED")
print("Timeline record limit: PASS")
print("Snapshot isolation: PASS")
print("Failed append atomicity: PASS")
print("Real image integration: PASS")
print("Deterministic reconstruction: PASS")
print("Damage cause attribution: DISABLED")
print("Actual HP change verification: DISABLED")
print("Inference authorization: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-007-4-A TEST: PASS")
