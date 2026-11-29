from copy import deepcopy
from time import perf_counter
import json

from dolphin_adapter.message_hp_association import (
    associate_message_hp
)

from dolphin_adapter.message_event_timeline import (
    MessageEventTimeline,
    SAFETY_FLAGS
)

from dolphin_adapter.hp_observation_timeline import (
    HPObservationTimeline
)

from dolphin_adapter.hp_inference_bridge import (
    build_hp_inference_diagnostic
)

assertions = 0
start = perf_counter()


def check(condition, label):

    global assertions

    assert condition, label
    assertions += 1


def hp(sequence, bounds, **changes):

    return {
        "battle_id": "test-battle",
        "subject_id": "enemy-slot-1",
        "species": "Suicune",
        "appearance_id": 1,
        "sequence": sequence,
        "continuity_confirmed": True,
        "observation": {
            "quality": "contiguous",
            "diagnostic_percent_range": bounds
        },
        **changes
    }


def message(
    sequence=10,
    actor="own",
    move="crunch",
    candidate_id=1,
    classification="new_diagnostic_candidate",
    **changes
):

    return {
        "battle_id": "test-battle",
        "sequence": sequence,
        "classification": classification,
        "candidate_id": candidate_id,
        "actor_candidate": actor,
        "move_candidate": move,
        "new_message_candidate": (
            classification == "new_diagnostic_candidate"
        ),
        **changes
    }


previous = hp(10, [90, 92])
current = hp(11, [50, 52])


def associate(
    records,
    before=previous,
    after=current,
    target_side="enemy",
    shared=True
):

    result = associate_message_hp(
        before,
        after,
        records,
        target_side=target_side,
        shared_sequence_confirmed=shared
    )

    for field in SAFETY_FLAGS:

        check(
            result[field] is False,
            "Unsafe flag: " + field
        )

    for field in (
        "direct_damage_candidate",
        "cause_verified",
        "actual_damage_verified",
        "probability_update_authorized",
        "formal_candidate_elimination_authorized"
    ):

        check(
            result[field] is False,
            "Unsafe promotion: " + field
        )

    check(
        result["formal_evidence"] is None,
        "Formal evidence generated"
    )

    return result


print("\n=== BASIC TEMPORAL ASSOCIATION ===")

result = associate([message()])

check(
    result["association_candidate"],
    "Expected association missing"
)

check(
    result["classification"]
    == "temporal_association_candidate",
    "Incorrect classification"
)

check(
    result["transition"]["delta_percentage_points"]
    == [-42, -38],
    "Incorrect HP change"
)

check(
    result["message_candidate"]["move_candidate"]
    == "crunch",
    "Move identity lost"
)

check(
    result["attribution"]["classification"]
    == "unknown",
    "Damage cause incorrectly established"
)

check(
    result["attribution"]["usable_for_inference"]
    is False,
    "Attribution authorization leak"
)

print("Temporal association: PASS")
print("Damage cause uncertainty: PRESERVED")

print("\n=== DUPLICATE AND INTERVAL PROTECTION ===")

duplicate = message(
    sequence=11,
    classification="duplicate_suppressed"
)

result = associate([
    message(),
    duplicate,
    deepcopy(duplicate)
])

check(
    result["association_candidate"],
    "Duplicate prevented valid association"
)

check(
    result["message_candidate"]["candidate_id"] == 1,
    "Candidate identity lost"
)

result = associate([duplicate])

check(
    not result["association_candidate"],
    "Duplicate alone established message start"
)

result = associate([
    message(),
    message(
        sequence=11,
        candidate_id=2,
        move="earthquake"
    )
])

check(
    not result["association_candidate"],
    "Multiple messages accepted"
)

result = associate([
    message(),
    message(
        sequence=11,
        classification="duplicate_suppressed",
        move="earthquake"
    )
])

check(
    not result["association_candidate"],
    "Conflicting candidate identity accepted"
)

result = associate([
    message(),
    message(move="earthquake")
])

check(
    not result["association_candidate"],
    "Conflicting sequence accepted"
)

result = associate([message(sequence=11)])

check(
    not result["association_candidate"],
    "Late message accepted"
)

result = associate([message(sequence=9)])

check(
    not result["association_candidate"],
    "Out of interval message accepted"
)

result = associate([
    message(),
    message(
        sequence=11,
        classification="held",
        actor=None,
        move=None,
        candidate_id=None
    )
])

check(
    not result["association_candidate"],
    "Uncertain interval accepted"
)

print("Duplicate protection: PASS")
print("Multiple message protection: PASS")
print("Observation interval protection: PASS")

print("\n=== HP AND IDENTITY PROTECTION ===")

cases = [
    ("missing message", [], previous, current, True),
    (
        "unconfirmed shared sequence",
        [message()], previous, current, False
    ),
    (
        "foreign battle",
        [message(battle_id="other")],
        previous, current, True
    ),
    (
        "changed appearance",
        [message()], previous,
        hp(11, [50, 52], appearance_id=2), True
    ),
    (
        "changed subject",
        [message()], previous,
        hp(11, [50, 52], subject_id="other"), True
    ),
    (
        "sequence gap",
        [message()], previous,
        hp(12, [50, 52]), True
    ),
    (
        "unconfirmed continuity",
        [message()], previous,
        hp(11, [50, 52], continuity_confirmed=False),
        True
    ),
    (
        "recovery",
        [message()], previous,
        hp(11, [95, 100]), True
    ),
    (
        "overlapping HP ranges",
        [message()], previous,
        hp(11, [89, 91]), True
    ),
    (
        "same side HP change",
        [message(actor="enemy")],
        previous, current, True
    ),
    (
        "unknown HP",
        [message()], previous,
        hp(
            11, None,
            observation={
                "quality": "ambiguous",
                "diagnostic_percent_range": None
            }
        ),
        True
    )
]

for label, records, before, after, shared in cases:

    result = associate(
        records,
        before,
        after,
        shared=shared
    )

    check(
        not result["association_candidate"],
        "Unsafe association: " + label
    )

print("HP direction protection: PASS")
print("Battle and subject isolation: PASS")
print("Continuity protection: PASS")
print("Same side HP change protection: PASS")

print("\n=== EXISTING TIMELINE INTEGRATION ===")

messages = MessageEventTimeline("test-battle")

first = messages.append({
    "battle_id": "test-battle",
    "sequence": 10,
    "continuity_confirmed": True,
    "boundary_observed": False,
    "recognition": {
        "actor_candidate": "own",
        "move_candidate": "crunch",
        "message_candidate": True
    }
})

second = messages.append({
    "battle_id": "test-battle",
    "sequence": 11,
    "continuity_confirmed": True,
    "boundary_observed": False,
    "recognition": {
        "actor_candidate": "own",
        "move_candidate": "crunch",
        "message_candidate": True
    }
})

timeline = HPObservationTimeline()

timeline.append(previous)
timeline.append(current)

snapshot = timeline.snapshot()

result = associate(
    [first, second],
    snapshot["records"][0],
    snapshot["records"][1]
)

check(
    result["association_candidate"],
    "Existing timeline integration failed"
)

check(
    result["transition"]
    == snapshot["transitions"][0],
    "HP timeline result changed"
)

print("BI-007 HP timeline integration: PASS")
print("BI-008 message timeline integration: PASS")

print("\n=== INFERENCE BRIDGE ISOLATION ===")

event = {
    "event_id": "diagnostic-only",
    "battle_id": current["battle_id"],
    "subject_id": current["subject_id"],
    "species": current["species"],
    "appearance_id": current["appearance_id"],
    "previous_sequence": 10,
    "current_sequence": 11,
    "kind": "unknown",
    "observed": False
}

bridge = build_hp_inference_diagnostic(
    previous,
    current,
    [event],
    [174, 184, 200, 207],
    event_coverage_confirmed=False
)

check(
    bridge["diagnostic_available"] is False,
    "Unverified message generated damage candidates"
)

check(
    bridge["formal_evidence"] is None,
    "Formal evidence generated"
)

check(
    bridge["probability_update_authorized"] is False,
    "Probability update enabled"
)

print("BI-007 inference isolation: PASS")

print("\n=== INPUT AND AUTHORIZATION GUARDS ===")

forged = message()

for field in SAFETY_FLAGS:
    forged[field] = True

original = deepcopy(forged)

result = associate([forged])

check(
    forged == original,
    "Message input mutated"
)

check(
    result["usable_for_inference"] is False,
    "Forged authorization accepted"
)

invalid = [
    [message(sequence=True)],
    [message(candidate_id=0)],
    [message(actor="invalid")],
    [message(move="")],
    [message(classification="invalid")],
    [message(new_message_candidate=False)]
]

for records in invalid:

    try:
        associate(records)

    except ValueError:
        check(True, "Invalid input rejected")

    else:
        raise AssertionError("Invalid input accepted")

print("Invalid input rejection: PASS")
print("Authorization isolation: PASS")

print("\n=== DETERMINISM AND PERFORMANCE ===")

records = [message(), duplicate]
original = deepcopy(records)

first = associate(records)
second = associate(list(reversed(records)))

check(first == second, "Order dependence")

check(
    records == original,
    "Message records mutated"
)

check(
    json.loads(json.dumps(first)) == first,
    "JSON incompatibility"
)

check(
    previous == hp(10, [90, 92]),
    "Previous HP mutated"
)

check(
    current == hp(11, [50, 52]),
    "Current HP mutated"
)

benchmark_start = perf_counter()

for _ in range(1000):

    result = associate_message_hp(
        previous,
        current,
        records,
        target_side="enemy",
        shared_sequence_confirmed=True
    )

    assert result["association_candidate"]

elapsed = perf_counter() - benchmark_start

print("\n=== FINAL VALIDATION ===")
print("Assertions:", assertions)
print("Message HP association: IMPLEMENTED")
print("Temporal association: PASS")
print("Duplicate protection: PASS")
print("Multiple message protection: PASS")
print("Observation interval protection: PASS")
print("Battle and subject isolation: PASS")
print("HP continuity protection: PASS")
print("BI-007 HP timeline integration: PASS")
print("BI-008 message timeline integration: PASS")
print("BI-007 inference isolation: PASS")
print("Invalid input rejection: PASS")
print("Authorization isolation: PASS")
print("Deterministic results: PASS")
print("Input integrity: PASS")
print("JSON compatibility: PASS")
print("Benchmark iterations: 1000")
print("Mean association ms:", round(elapsed, 6))
print("Elapsed seconds:", round(perf_counter() - start, 3))
print("Shared live sequence: NOT_CONNECTED")
print("Actual damage cause: UNVERIFIED")
print("Event coverage: UNCONFIRMED")
print("Formal evidence generation: DISABLED")
print("Probability updates: DISABLED")
print("EnemyBelief integration: NOT_CONNECTED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-008-5-A TEST: PASS")