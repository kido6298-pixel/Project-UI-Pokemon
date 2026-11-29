from copy import deepcopy
from itertools import product
from pathlib import Path
from PIL import Image
import json

from dolphin_adapter.hp_observation import (
    observe_enemy_hp
)

from dolphin_adapter.hp_inference_bridge import (
    build_hp_inference_diagnostic
)

checks = 0


def check(condition, label):
    global checks
    assert condition, label
    checks += 1


def record(sequence, bounds, **changes):

    result = {
        "battle_id": "battle-1",
        "subject_id": "enemy-1",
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


def event(kind="direct_damage", **changes):

    result = {
        "event_id": "event-1",
        "battle_id": "battle-1",
        "subject_id": "enemy-1",
        "species": "Suicune",
        "appearance_id": 1,
        "previous_sequence": 1,
        "current_sequence": 2,
        "kind": kind,
        "observed": True
    }

    result.update(changes)
    return result


def safety(result):

    return (
        result["formal_evidence"] is None
        and result["formal_evidence_authorized"] is False
        and result["formal_candidate_elimination_authorized"]
        is False
        and result["probability_update_authorized"] is False
        and result["usable_for_inference"] is False
        and result["diagnostic_only"] is True
        and result["execution_authorized"] is False
        and result["ready_for_execution"] is False
    )


def build(
    before,
    after,
    events=None,
    maxima=None,
    coverage=True
):

    return build_hp_inference_diagnostic(
        before,
        after,
        [event()] if events is None else events,
        [200] if maxima is None else maxima,
        event_coverage_confirmed=coverage
    )


before = record(1, [90, 92])
after = record(2, [50, 52])

print("\n=== BASIC DAMAGE RESOLUTION ===")

result = build(before, after)

check(
    result["diagnostic_available"],
    "diagnostic available"
)

check(
    result["diagnostic_damage_range"] == [76, 84],
    "damage interval"
)

check(
    result["damage_candidates"][0]["damage_candidates"]
    == list(range(76, 85)),
    "integer damage candidates"
)

check(
    result["diagnostic_damage_candidate_count"] == 9,
    "damage candidate count"
)

check(safety(result), "formal safety")

print("Basic damage resolution: PASS")

print("\n=== MULTIPLE MAXIMUM HP VALUES ===")

result = build(
    before,
    after,
    maxima=[207, 174, 200, 174, 184]
)

check(
    [
        row["max_hp"]
        for row in result["damage_candidates"]
    ] == [174, 184, 200, 207],
    "maximum HP identity preserved"
)

check(
    result["before_candidates"]["formal_pair_count"]
    == 175 + 185 + 201 + 208,
    "before formal candidates preserved"
)

check(
    result["after_candidates"]["formal_pair_count"]
    == 175 + 185 + 201 + 208,
    "after formal candidates preserved"
)

check(safety(result), "multiple maximum safety")

print("Multiple maximum HP values: PASS")

print("\n=== BRUTE FORCE CROSS CHECK ===")

scenarios = 0

for maximum in (
    100, 150, 174, 184,
    200, 207, 250, 300,
    362, 714
):

    for before_bounds, after_bounds in (
        ([90, 92], [50, 52]),
        ([95, 100], [20, 22]),
        ([60, 65], [30, 35]),
        ([10, 15], [1, 5]),
        ([99, 100], [98, 98.5]),
        ([70, 75], [20, 25])
    ):

        result = build(
            record(1, before_bounds),
            record(2, after_bounds),
            maxima=[maximum]
        )

        prior = result[
            "before_candidates"
        ]["results"][0]["diagnostic_candidates"]

        later = result[
            "after_candidates"
        ]["results"][0]["diagnostic_candidates"]

        expected = sorted({
            hp_before - hp_after
            for hp_before, hp_after
            in product(prior, later)
            if hp_before > hp_after > 0
        })

        if 0 in prior or 0 in later:
            expected = []

        rows = result["damage_candidates"]

        actual = (
            rows[0]["damage_candidates"]
            if rows else []
        )

        check(
            actual == expected,
            (maximum, before_bounds, after_bounds)
        )

        check(safety(result), "cross check safety")

        scenarios += 1

print("Brute force scenarios:", scenarios)
print("Brute force cross check: PASS")

print("\n=== UNSUPPORTED CAUSES ===")

cases = [
    [event("residual_damage")],
    [event("recoil_damage")],
    [event("entry_hazard")],
    [event("recovery")],
    [event("unknown")],
    [],
    [
        event(),
        event(
            "residual_damage",
            event_id="event-2"
        )
    ],
    [
        event(),
        event(event_id="event-2")
    ],
    [
        event(),
        event("residual_damage")
    ],
    [event(observed=False)],
    [event(subject_id="other")]
]

for events in cases:

    result = build(before, after, events)

    check(
        not result["diagnostic_available"],
        "unsupported cause held"
    )

    check(
        result["damage_candidates"] == [],
        "unsupported cause not promoted"
    )

    check(safety(result), "unsupported safety")

result = build(
    before,
    after,
    coverage=False
)

check(
    not result["diagnostic_available"],
    "unconfirmed event coverage held"
)

check(safety(result), "coverage safety")

print("Unsupported causes: PASS")

print("\n=== LOW HP AND FAINTING PROTECTION ===")

for current in (
    record(2, [0, 0]),
    record(2, [0, 1]),
    record(
        2,
        None,
        observation={
            "quality": "low_or_unknown",
            "diagnostic_percent_range": [0, 15]
        }
    ),
    record(
        2,
        None,
        observation={"quality": "ambiguous"}
    )
):

    result = build(before, current)

    check(
        not result["diagnostic_available"],
        "low HP or fainting held"
    )

    check(
        result["damage_candidates"] == [],
        "low HP not promoted"
    )

    check(safety(result), "low HP safety")

print("Low HP and fainting protection: PASS")

print("\n=== CONTINUITY AND IDENTITY ===")

for current in (
    record(2, [50, 52], continuity_confirmed=False),
    record(2, [50, 52], appearance_id=2),
    record(2, [50, 52], species="Zapdos"),
    record(2, [50, 52], battle_id="battle-2"),
    record(2, [50, 52], subject_id="enemy-2"),
    record(3, [50, 52]),
    record(2, [91, 93]),
    record(2, [90, 92])
):

    result = build(before, current)

    check(
        not result["diagnostic_available"],
        "invalid transition held"
    )

    check(safety(result), "transition safety")

print("Continuity and identity: PASS")

print("\n=== FORGED AUTHORIZATION FLAGS ===")

forged_before = deepcopy(before)
forged_after = deepcopy(after)

for row in (forged_before, forged_after):

    row["observation"].update({
        "range_calibrated": True,
        "exact_hp_verified": True,
        "usable_for_inference": True,
        "execution_authorized": True,
        "ready_for_execution": True
    })

result = build(
    forged_before,
    forged_after
)

check(
    safety(result),
    "external authorization cannot promote evidence"
)

check(
    result["formal_evidence"] is None,
    "no formal evidence"
)

print("Authorization isolation: PASS")

print("\n=== DETERMINISM AND IMMUTABILITY ===")

events = [event()]
maxima = [207, 200, 174, 184]

original = deepcopy(
    [before, after, events, maxima]
)

first = build(
    before,
    after,
    events,
    maxima
)

second = build(
    before,
    after,
    events,
    list(reversed(maxima))
)

check(
    first == second,
    "deterministic ordering"
)

check(
    [before, after, events, maxima] == original,
    "input immutability"
)

serialized = json.dumps(
    first,
    sort_keys=True,
    allow_nan=False
)

check(
    json.loads(serialized) == first,
    "JSON round trip"
)

first["damage_candidates"].clear()

check(
    build(
        before,
        after,
        events,
        maxima
    ) == second,
    "output isolation"
)

print("Determinism and immutability: PASS")

print("\n=== SAVED IMAGE INTEGRATION ===")

root = Path("data/dolphin/screens")

observations = []

for name in (
    "20261128_153529.png",
    "20261128_153827.png",
    "20261128_154746.png"
):

    with Image.open(root / name) as image:
        observations.append(
            observe_enemy_hp(image)
        )

for index in range(len(observations) - 1):

    result = build(
        record(
            1,
            None,
            observation=observations[index]
        ),
        record(
            2,
            None,
            observation=observations[index + 1],
            continuity_confirmed=False
        ),
        events=[],
        maxima=[150, 174, 184, 200, 207, 250],
        coverage=False
    )

    check(
        not result["diagnostic_available"],
        "real image continuity not assumed"
    )

    check(safety(result), "real image safety")

print("Saved image integration: PASS")

print("\n=== FINAL VALIDATION ===")
print("Assertions:", checks)
print("Damage candidate conversion: PASS")
print("Multiple maximum HP values: PASS")
print("Brute force scenarios:", scenarios)
print("Unsupported causes: BLOCKED")
print("Low HP and fainting: BLOCKED")
print("Continuity and identity: PASS")
print("Authorization isolation: PASS")
print("Deterministic JSON output: PASS")
print("Saved image integration: PASS")
print("Formal evidence generation: DISABLED")
print("Formal candidate elimination: DISABLED")
print("Probability updates: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-007-6-A TEST: PASS")
