from copy import deepcopy
from time import perf_counter
import json

from dolphin_adapter.message_hp_window import (
    associate_message_hp_window,
    MAX_WINDOW_FRAMES
)

from dolphin_adapter.message_event_timeline import (
    MessageEventTimeline,
    SAFETY_FLAGS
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


def messages(count, dropouts=(), changes=None):

    timeline = MessageEventTimeline("test-battle")
    result = []

    for sequence in range(1, count + 1):

        actor = "own"
        move = "crunch"

        if sequence in dropouts:
            actor = None
            move = None

        if changes and sequence in changes:
            actor, move = changes[sequence]

        result.append(timeline.append({
            "battle_id": "test-battle",
            "sequence": sequence,
            "continuity_confirmed": True,
            "boundary_observed": False,
            "recognition": {
                "actor_candidate": actor,
                "move_candidate": move,
                "message_candidate": (
                    actor is not None
                    and move is not None
                )
            }
        }))

    return result


def run(
    hp_records,
    message_records,
    *,
    shared=True,
    target_side="enemy"
):

    result = associate_message_hp_window(
        hp_records,
        message_records,
        target_side=target_side,
        shared_sequence_confirmed=shared
    )

    for field in SAFETY_FLAGS:

        check(
            result[field] is False,
            "Unsafe authorization: " + field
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
            "Unsafe evidence: " + field
        )

    check(
        result["formal_evidence"] is None,
        "Formal evidence generated"
    )

    return result


def require_held(hps, msgs, reason, **kwargs):

    result = run(hps, msgs, **kwargs)

    check(
        not result["association_candidate"],
        "Unsafe association: " + reason
    )

    check(
        reason in result["reasons"],
        "Missing hold reason: " + reason
    )


print("\n=== MULTI-FRAME ASSOCIATION ===")

hps = [
    hp(1, [98, 100]),
    hp(2, [98, 100]),
    hp(3, [78, 80]),
    hp(4, [58, 60]),
    hp(5, [48, 50])
]

msgs = messages(5)

result = run(hps, msgs)

check(
    result["association_candidate"],
    "Multi-frame association missing"
)

check(
    result["diagnostic_delta_percentage_points"]
    == [-52, -48],
    "Incorrect endpoint HP range"
)

check(
    len(result["adjacent_transitions"]) == 4,
    "Missing adjacent transitions"
)

check(
    result["observed_sequence_complete"],
    "Complete sequence not recognized"
)

check(
    result["event_coverage_confirmed"] is False,
    "Frame coverage promoted to event coverage"
)

print("Multi-frame association: PASS")
print("Delayed HP decrease: PASS")
print("HP endpoint range: PASS")

print("\n=== ADJACENT COMPATIBILITY ===")

result = run(
    [hp(1, [90, 92]), hp(2, [50, 52])],
    messages(2)
)

check(
    result["association_candidate"],
    "Adjacent compatibility failed"
)

check(
    result["adjacent_association"][
        "association_candidate"
    ],
    "Existing association not reused"
)

print("BI-008-5-A compatibility: PASS")

print("\n=== RECOGNITION DROPOUT ===")

result = run(
    hps,
    messages(5, dropouts=(3, 4))
)

check(
    result["association_candidate"],
    "Benign dropout rejected"
)

check(
    result["recognition_dropout_count"] == 2,
    "Dropout count incorrect"
)

check(
    result["event_coverage_confirmed"] is False,
    "Dropout coverage incorrectly verified"
)

bad = messages(5, dropouts=(3,))

bad[2]["reasons"] = [
    "sequence_gap"
]

require_held(
    hps,
    bad,
    "unsafe_message_dropout"
)

bad = messages(5, dropouts=(3,))

bad[2]["move_candidate"] = "earthquake"

require_held(
    hps,
    bad,
    "ambiguous_held_message"
)

print("Diagnostic dropout handling: PASS")
print("Ambiguous dropout protection: PASS")

print("\n=== CONTINUITY AND IDENTITY ===")

require_held(
    hps,
    msgs,
    "shared_sequence_unconfirmed",
    shared=False
)

require_held(
    hps[:2] + hps[3:],
    msgs,
    "hp_sequence_gap_or_reordering"
)

require_held(
    list(reversed(hps)),
    msgs,
    "hp_sequence_gap_or_reordering"
)

bad = deepcopy(hps)
bad[2]["continuity_confirmed"] = False

require_held(
    bad,
    msgs,
    "hp_continuity_unconfirmed"
)

for field, value in (
    ("battle_id", "other-battle"),
    ("subject_id", "other-subject"),
    ("species", "Garchomp"),
    ("appearance_id", 2)
):

    bad = deepcopy(hps)
    bad[2][field] = value

    require_held(
        bad,
        msgs,
        "hp_identity_changed"
    )

bad = deepcopy(msgs)
bad[2]["battle_id"] = "other-battle"

require_held(
    hps,
    bad,
    "foreign_battle_message"
)

require_held(
    hps,
    msgs[:2] + msgs[3:],
    "message_sequence_incomplete"
)

bad = deepcopy(msgs)
bad[2] = deepcopy(bad[1])

require_held(
    hps,
    bad,
    "duplicate_message_sequence"
)

bad = deepcopy(msgs)
bad[-1]["sequence"] = 6

require_held(
    hps,
    bad,
    "message_outside_window"
)

print("Sequence continuity: PASS")
print("Battle and subject identity: PASS")
print("Incomplete observation protection: PASS")

print("\n=== MESSAGE CONFLICT PROTECTION ===")

bad = deepcopy(msgs)

bad[2]["classification"] = (
    "new_diagnostic_candidate"
)

bad[2]["new_message_candidate"] = True
bad[2]["candidate_id"] = 2

require_held(
    hps,
    bad,
    "additional_message_or_boundary"
)

bad = deepcopy(msgs)
bad[2]["move_candidate"] = "earthquake"

require_held(
    hps,
    bad,
    "message_identity_changed"
)

bad = deepcopy(msgs)

bad[2].update({
    "classification": "diagnostic_boundary",
    "candidate_id": None,
    "actor_candidate": None,
    "move_candidate": None,
    "new_message_candidate": False
})

require_held(
    hps,
    bad,
    "additional_message_or_boundary"
)

require_held(
    hps,
    msgs,
    "same_side_hp_change",
    target_side="own"
)

bad = messages(
    5,
    changes={3: ("enemy", "earthquake")}
)

require_held(
    hps,
    bad,
    "ambiguous_held_message"
)

print("Multiple message protection: PASS")
print("Boundary isolation: PASS")
print("Same-turn uncertainty protection: PASS")

print("\n=== HP DIRECTION AND QUALITY ===")

bad = deepcopy(hps)

bad[2]["observation"] = {
    "quality": "ambiguous",
    "diagnostic_percent_range": None
}

require_held(
    bad,
    msgs,
    "hp_quality_insufficient"
)

bad = [
    hp(1, [90, 92]),
    hp(2, [40, 42]),
    hp(3, [60, 62]),
    hp(4, [30, 32]),
    hp(5, [20, 22])
]

require_held(
    bad,
    msgs,
    "hp_increase_inside_window"
)

# Adjacent overlapping ranges can hide
# a cumulative incompatible increase.

bad = [
    hp(1, [40, 42]),
    hp(2, [41, 43]),
    hp(3, [42, 44]),
    hp(4, [43, 45]),
    hp(5, [20, 22])
]

require_held(
    bad,
    msgs,
    "hp_increase_inside_window"
)

require_held(
    [hp(i, [90, 92]) for i in range(1, 6)],
    msgs,
    "net_hp_decrease_not_established"
)

require_held(
    [
        hp(1, [90, 92]),
        hp(2, [89, 91]),
        hp(3, [89, 91]),
        hp(4, [89, 91]),
        hp(5, [89, 91])
    ],
    msgs,
    "net_hp_decrease_not_established"
)

print("HP quality protection: PASS")
print("HP increase protection: PASS")
print("Cumulative HP increase protection: PASS")
print("Uncertain net decrease protection: PASS")

print("\n=== CAPACITY AND INVALID INPUT ===")

large_hps = [
    hp(
        sequence,
        [98, 100] if sequence == 1 else [48, 50]
    )
    for sequence in range(
        1,
        MAX_WINDOW_FRAMES + 1
    )
]

large_msgs = messages(MAX_WINDOW_FRAMES)

result = run(large_hps, large_msgs)

check(
    result["association_candidate"],
    "Maximum window rejected"
)

check(
    result["frame_count"] == MAX_WINDOW_FRAMES,
    "Window length incorrect"
)

invalid = [
    ([], []),
    (hps[:1], msgs[:1]),
    (
        large_hps + [hp(121, [48, 50])],
        large_msgs
    ),
    (
        large_hps,
        large_msgs + [deepcopy(large_msgs[-1])]
    )
]

for hp_input, message_input in invalid:

    try:
        run(hp_input, message_input)

    except ValueError:
        check(True, "Invalid capacity rejected")

    else:
        raise AssertionError("Invalid capacity accepted")

print("Window capacity: PASS")
print("Invalid input rejection: PASS")

print("\n=== DETERMINISM AND AUTHORIZATION ===")

original_hps = deepcopy(hps)
original_msgs = deepcopy(msgs)

first = run(hps, msgs)
second = run(hps, list(reversed(msgs)))

check(
    first == second,
    "Message order dependence"
)

check(
    hps == original_hps,
    "HP input mutated"
)

check(
    msgs == original_msgs,
    "Message input mutated"
)

check(
    json.loads(json.dumps(first)) == first,
    "JSON incompatibility"
)

forged = deepcopy(msgs)

for record in forged:

    for field in SAFETY_FLAGS:
        record[field] = True

result = run(hps, forged)

check(
    result["usable_for_inference"] is False,
    "Authorization leak"
)

print("Determinism: PASS")
print("Input integrity: PASS")
print("JSON compatibility: PASS")
print("Authorization isolation: PASS")

print("\n=== PERFORMANCE ===")

for count, iterations in (
    (5, 1000),
    (30, 200),
    (120, 100)
):

    benchmark_hps = [
        hp(
            sequence,
            [98, 100] if sequence == 1 else [48, 50]
        )
        for sequence in range(1, count + 1)
    ]

    benchmark_msgs = messages(count)

    benchmark_start = perf_counter()

    for _ in range(iterations):

        result = associate_message_hp_window(
            benchmark_hps,
            benchmark_msgs,
            target_side="enemy",
            shared_sequence_confirmed=True
        )

        assert result["association_candidate"]

    elapsed = perf_counter() - benchmark_start

    print(
        "Window frames:", count,
        "Iterations:", iterations,
        "Mean ms:",
        round(elapsed * 1000 / iterations, 6)
    )

print("\n=== FINAL VALIDATION ===")
print("Assertions:", assertions)
print("Multi-frame HP association: IMPLEMENTED")
print("Maximum window frames:", MAX_WINDOW_FRAMES)
print("Delayed HP decrease: PASS")
print("Adjacent association compatibility: PASS")
print("Diagnostic dropout handling: PASS")
print("Sequence continuity protection: PASS")
print("Battle and subject isolation: PASS")
print("Incomplete observation protection: PASS")
print("Multiple message protection: PASS")
print("Boundary isolation: PASS")
print("HP quality protection: PASS")
print("Cumulative HP increase protection: PASS")
print("Window capacity protection: PASS")
print("Determinism: PASS")
print("Input integrity: PASS")
print("JSON compatibility: PASS")
print("Authorization isolation: PASS")
print("Elapsed seconds:", round(perf_counter() - start, 3))
print("Real image sequence integration: NOT_CONNECTED")
print("Actual event coverage: UNCONFIRMED")
print("Recognition reliability calibration: UNVERIFIED")
print("Same-turn message transitions: HELD")
print("Actual damage cause: UNVERIFIED")
print("Formal evidence generation: DISABLED")
print("Probability updates: DISABLED")
print("EnemyBelief integration: NOT_CONNECTED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-008-5-B-6-A TEST: PASS")