from copy import deepcopy

from dolphin_adapter.hp_change_attribution import (
    attribute_hp_change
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


def event(kind, event_id="event-1", **changes):

    result = {
        "event_id": event_id,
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
        result["cause_verified"] is False
        and result["actual_damage_verified"] is False
        and result["usable_for_inference"] is False
        and result["diagnostic_only"] is True
        and result["execution_authorized"] is False
        and result["ready_for_execution"] is False
    )


before = record(1, [90, 92])
after = record(2, [50, 52])

print("\n=== SINGLE DAMAGE EVENTS ===")

for kind in (
    "direct_damage",
    "residual_damage",
    "recoil_damage",
    "entry_hazard"
):

    result = attribute_hp_change(
        before,
        after,
        [event(kind)],
        event_coverage_confirmed=True
    )

    check(
        result["classification"] == kind,
        kind
    )

    check(
        result["single_direct_damage_candidate"]
        == (kind == "direct_damage"),
        "direct damage candidate"
    )

    check(safety(result), "damage safety")

print("Single damage events: PASS")

print("\n=== RECOVERY ===")

result = attribute_hp_change(
    record(1, [30, 32]),
    record(2, [50, 52]),
    [event("recovery")],
    event_coverage_confirmed=True
)

check(
    result["classification"] == "recovery",
    "recovery"
)

check(
    not result["single_direct_damage_candidate"],
    "recovery not damage"
)

check(safety(result), "recovery safety")

print("Recovery: PASS")

print("\n=== MIXED EVENTS ===")

for kinds in (
    ("direct_damage", "residual_damage"),
    ("direct_damage", "recovery"),
    ("direct_damage", "direct_damage"),
    ("recoil_damage", "residual_damage"),
    ("entry_hazard", "direct_damage")
):

    events = [
        event(kind, f"event-{index}")
        for index, kind in enumerate(kinds)
    ]

    result = attribute_hp_change(
        before,
        after,
        events,
        event_coverage_confirmed=True
    )

    check(
        result["classification"] == "mixed",
        kinds
    )

    check(
        not result["single_direct_damage_candidate"],
        "mixed not direct damage"
    )

    check(safety(result), "mixed safety")

print("Mixed events: PASS")

print("\n=== UNKNOWN AND INCOMPLETE CONTEXT ===")

cases = [
    (
        [event("direct_damage")],
        False,
        "event_coverage_unconfirmed"
    ),
    (
        [],
        True,
        "missing_relevant_events"
    ),
    (
        [event("direct_damage", observed=False)],
        True,
        "unobserved_event"
    ),
    (
        [event("unknown")],
        True,
        "unknown_event_cause"
    ),
    (
        [event("recovery")],
        True,
        "event_direction_mismatch"
    )
]

for events, coverage, reason in cases:

    result = attribute_hp_change(
        before,
        after,
        events,
        event_coverage_confirmed=coverage
    )

    check(
        result["classification"] == "unknown",
        reason
    )

    check(reason in result["reasons"], reason)

    check(
        not result["single_direct_damage_candidate"],
        "incomplete context blocked"
    )

    check(safety(result), "unknown safety")

print("Incomplete context protection: PASS")

print("\n=== DUPLICATE EVENTS ===")

original = event("direct_damage")

result = attribute_hp_change(
    before,
    after,
    [original, deepcopy(original)],
    event_coverage_confirmed=True
)

check(
    result["duplicate_event_count"] == 1,
    "duplicate counted"
)

check(
    result["event_ids"] == ["event-1"],
    "duplicate removed"
)

check(
    result["classification"] == "direct_damage",
    "duplicate does not become mixed"
)

result = attribute_hp_change(
    before,
    after,
    [
        original,
        event("residual_damage")
    ],
    event_coverage_confirmed=True
)

check(
    result["classification"] == "unknown",
    "conflicting duplicate blocked"
)

check(
    "conflicting_duplicate_event" in result["reasons"],
    "conflict reason"
)

check(safety(result), "duplicate safety")

print("Duplicate protection: PASS")

print("\n=== IDENTITY AND INTERVAL PROTECTION ===")

for field, value in (
    ("battle_id", "battle-2"),
    ("subject_id", "enemy-2"),
    ("species", "Zapdos"),
    ("appearance_id", 2),
    ("previous_sequence", 0),
    ("current_sequence", 3)
):

    result = attribute_hp_change(
        before,
        after,
        [
            event(
                "direct_damage",
                **{field: value}
            )
        ],
        event_coverage_confirmed=True
    )

    check(
        result["excluded_event_count"] == 1,
        field
    )

    check(
        result["classification"] == "unknown",
        "foreign event excluded"
    )

    check(
        not result["single_direct_damage_candidate"],
        "foreign event not promoted"
    )

print("Identity and interval protection: PASS")

print("\n=== TRANSITION GUARDS ===")

for current in (
    record(2, [91, 93]),
    record(2, [90, 92]),
    record(2, [50, 52], continuity_confirmed=False),
    record(2, [50, 52], appearance_id=2),
    record(3, [50, 52]),
    record(
        2,
        None,
        observation={"quality": "ambiguous"}
    )
):

    result = attribute_hp_change(
        before,
        current,
        [event("direct_damage")],
        event_coverage_confirmed=True
    )

    check(
        result["classification"] == "unknown",
        "invalid transition blocked"
    )

    check(
        not result["single_direct_damage_candidate"],
        "no direct damage promotion"
    )

    check(safety(result), "transition safety")

print("Transition guards: PASS")

print("\n=== INVALID INPUT ===")

invalid = [
    None,
    {},
    event("unsupported"),
    event("direct_damage", event_id=""),
    event("direct_damage", observed=1),
    event("direct_damage", appearance_id=True),
    event("direct_damage", current_sequence=1)
]

for item in invalid:

    try:
        attribute_hp_change(
            before,
            after,
            [item]
        )
    except ValueError:
        checks += 1
    else:
        raise AssertionError(
            "Invalid event accepted"
        )

try:
    attribute_hp_change(
        before,
        after,
        [],
        event_coverage_confirmed=1
    )
except ValueError:
    checks += 1
else:
    raise AssertionError(
        "Invalid coverage accepted"
    )

print("Invalid input rejection: PASS")

print("\n=== IMMUTABILITY AND REPRODUCIBILITY ===")

events = [
    event("direct_damage", "event-2"),
    event("residual_damage", "event-1")
]

original = deepcopy(
    [before, after, events]
)

first = attribute_hp_change(
    before,
    after,
    events,
    event_coverage_confirmed=True
)

second = attribute_hp_change(
    before,
    after,
    list(reversed(events)),
    event_coverage_confirmed=True
)

check(first == second, "deterministic ordering")

check(
    [before, after, events] == original,
    "input immutability"
)

first["event_ids"].clear()

check(
    attribute_hp_change(
        before,
        after,
        events,
        event_coverage_confirmed=True
    ) == second,
    "output isolation"
)

print("\n=== FINAL VALIDATION ===")
print("Assertions:", checks)
print("Direct damage classification: PASS")
print("Residual damage classification: PASS")
print("Recoil classification: PASS")
print("Entry hazard classification: PASS")
print("Recovery classification: PASS")
print("Mixed event protection: PASS")
print("Unknown cause protection: PASS")
print("Duplicate event protection: PASS")
print("Identity and interval protection: PASS")
print("Transition guards: PASS")
print("Deterministic classification: PASS")
print("Actual event verification: DISABLED")
print("Actual damage verification: DISABLED")
print("Inference authorization: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-007-5-A TEST: PASS")
