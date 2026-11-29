from pathlib import Path
from copy import deepcopy
from collections import Counter
from time import perf_counter
import json
import os

from dolphin_adapter.hp_visibility_gate import (
    gate_hp_observation,
    HPVisibilityTracker
)

start = perf_counter()
assertions = 0


def check(condition, label):

    global assertions

    assert condition, label
    assertions += 1


def observation(bounds, quality="contiguous"):

    return {
        "quality": quality,
        "diagnostic_percent_range": bounds
    }


def record(sequence, bounds, **changes):

    return {
        "battle_id": "test-battle",
        "subject_id": "enemy-slot-1",
        "species": "Suicune",
        "appearance_id": 1,
        "sequence": sequence,
        "continuity_confirmed": True,
        "observation": observation(bounds),
        **changes
    }


print("\n=== SCREEN GATE TEST ===")

for screen in (
    "battle_command",
    "battle_move",
    "battle_switch",
    "unknown"
):

    for quality, bounds in (
        ("contiguous", [50, 52]),
        ("low_or_unknown", [0, 15]),
        ("ambiguous", None)
    ):

        for message in (False, True):

            result = gate_hp_observation(
                screen,
                observation(bounds, quality),
                message_candidate=message
            )

            expected = (
                screen in (
                    "battle_command",
                    "battle_move"
                )
                and quality == "contiguous"
                and not message
            )

            check(
                result["observation_available"]
                == expected,
                "Incorrect availability"
            )

            check(
                result["diagnostic_percent_range"]
                == (bounds if expected else None),
                "Unavailable HP leaked"
            )

            for field in (
                "visibility_verified",
                "range_calibrated",
                "actual_hp_verified",
                "usable_for_inference",
                "execution_authorized",
                "ready_for_execution"
            ):

                check(
                    result[field] is False,
                    "Unsafe authorization"
                )

print("Screen gate: PASS")
print("Low-or-unknown isolation: PASS")
print("Message display isolation: PASS")

print("\n=== STALE HP REFERENCE TEST ===")

tracker = HPVisibilityTracker()

first = tracker.append(
    record(1, [98, 100]),
    "battle_command"
)

check(
    first["current_hp_range"] == [98, 100],
    "Initial HP unavailable"
)

for sequence in range(2, 20):

    hidden = tracker.append(
        record(
            sequence,
            [0, 15],
            observation=observation(
                [0, 15],
                "low_or_unknown"
            )
        ),
        "unknown",
        message_candidate=True
    )

    check(
        hidden["current_hp_range"] is None,
        "Hidden HP became current HP"
    )

    check(
        hidden["reference_is_stale"],
        "Reference not marked stale"
    )

    check(
        hidden["last_available_reference"][
            "diagnostic_percent_range"
        ] == [98, 100],
        "Reference overwritten"
    )

    check(
        hidden["formal_evidence"] is None,
        "Formal evidence generated"
    )

restored = tracker.append(
    record(20, [50, 52]),
    "battle_command"
)

check(
    restored["observation_restored_candidate"],
    "Restoration not recognized"
)

check(
    restored["current_hp_range"] == [50, 52],
    "Restored HP incorrect"
)

check(
    restored["previous_available_reference"][
        "diagnostic_percent_range"
    ] == [98, 100],
    "Previous HP lost"
)

check(
    restored["damage_cause_verified"] is False,
    "Damage cause incorrectly verified"
)

check(
    restored["hp_change_verified"] is False,
    "Actual HP change incorrectly verified"
)

print("Hidden HP reference retention: PASS")
print("Stale reference isolation: PASS")
print("Observation restoration: PASS")

print("\n=== IDENTITY AND CONTINUITY ===")

for changes in (
    {"battle_id": "other-battle"},
    {"subject_id": "other-slot"},
    {"species": "Garchomp"},
    {"appearance_id": 2},
    {"continuity_confirmed": False}
):

    tracker = HPVisibilityTracker()

    tracker.append(
        record(1, [98, 100]),
        "battle_command"
    )

    result = tracker.append(
        record(2, [0, 15], **changes),
        "unknown"
    )

    check(
        result["last_available_reference"] is None,
        "Reference crossed identity or continuity"
    )

    check(
        result["identity_or_continuity_reset"],
        "Missing reset"
    )

tracker = HPVisibilityTracker()

tracker.append(
    record(1, [98, 100]),
    "battle_command"
)

result = tracker.append(
    record(3, [0, 15]),
    "unknown"
)

check(
    result["last_available_reference"] is None,
    "Reference crossed sequence gap"
)

try:

    tracker.append(
        record(3, [98, 100]),
        "battle_command"
    )

except ValueError:
    check(True, "Duplicate sequence rejected")

else:
    raise AssertionError(
        "Duplicate sequence accepted"
    )

print("Identity isolation: PASS")
print("Continuity isolation: PASS")
print("Sequence gap protection: PASS")

print("\n=== INPUT AND OUTPUT INTEGRITY ===")

source = record(1, [98, 100])
original = deepcopy(source)

tracker = HPVisibilityTracker()

result = tracker.append(
    source,
    "battle_command"
)

result["last_available_reference"][
    "diagnostic_percent_range"
][0] = 0

next_result = tracker.append(
    record(2, [0, 15]),
    "unknown"
)

check(
    next_result["last_available_reference"][
        "diagnostic_percent_range"
    ] == [98, 100],
    "Internal state mutated"
)

check(
    source == original,
    "Input mutated"
)

check(
    json.loads(json.dumps(next_result))
    == next_result,
    "JSON incompatibility"
)

print("Copy isolation: PASS")
print("Input integrity: PASS")
print("JSON compatibility: PASS")

print("\n=== SAVED IMAGE AUDIT REGRESSION ===")

root = Path(os.environ["BI008_OUTPUT"])

audit = json.loads(
    (root / "integrated_observation_audit.json")
    .read_text(encoding="utf-8")
)

counts = Counter()

check(
    len(audit["records"]) == 460,
    "Unexpected audit size"
)

for row in audit["records"]:

    result = gate_hp_observation(
        row["screen"],
        observation(
            row["hp_range"],
            row["hp_quality"]
        ),
        message_candidate=row["message_candidate"]
    )

    counts[
        result["classification"]
    ] += 1

    if row["message_candidate"]:

        counts["message_images"] += 1

        check(
            not result["observation_available"],
            "Message image accepted"
        )

        check(
            result["diagnostic_percent_range"]
            is None,
            "False low HP retained"
        )

        counts["message_images_held"] += 1

    if row["screen"] not in (
        "battle_command",
        "battle_move"
    ):

        check(
            not result["observation_available"],
            "Unsupported screen accepted"
        )

    check(
        result["usable_for_inference"] is False,
        "Inference authorization leaked"
    )

check(
    counts["message_images"] == 10,
    "Unexpected message image count"
)

check(
    counts["message_images_held"] == 10,
    "Message image protection failed"
)

check(
    counts["diagnostic_observation_candidate"] > 0,
    "No valid diagnostic observations"
)

print("Saved audit records: 460")
print(
    "Available diagnostic observations:",
    counts["diagnostic_observation_candidate"]
)
print(
    "Unavailable observations:",
    counts["unavailable"]
)
print("Message image protection: 10/10 PASS")
print("Unsupported screen protection: PASS")

print("\n=== FINAL VALIDATION ===")
print("Assertions:", assertions)
print("HP visibility gate: IMPLEMENTED")
print("Hidden HP isolation: PASS")
print("Stale HP reference retention: PASS")
print("Observation restoration: PASS")
print("Identity isolation: PASS")
print("Continuity isolation: PASS")
print("Saved audit regression: 460/460 PASS")
print("Message image protection: 10/10 PASS")
print("Input integrity: PASS")
print("JSON compatibility: PASS")
print("Elapsed seconds:", round(perf_counter() - start, 3))
print("Live visibility verification: UNVERIFIED")
print("Hidden interval damage attribution: DISABLED")
print("Formal evidence generation: DISABLED")
print("EnemyBelief integration: NOT_CONNECTED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-008-6-E TEST: PASS")