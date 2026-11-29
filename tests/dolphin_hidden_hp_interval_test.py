from copy import deepcopy
from time import perf_counter
import json

from dolphin_adapter.hidden_hp_interval import (
    analyze_hidden_hp_interval,
    MAX_INTERVAL_FRAMES
)

from dolphin_adapter.message_event_timeline import (
    MessageEventTimeline,
    SAFETY_FLAGS
)

start = perf_counter()
assertions = 0


def check(condition, label):

    global assertions

    assert condition, label
    assertions += 1


def make_frames(count=5, actor="own"):

    timeline = MessageEventTimeline(
        "test-battle"
    )

    frames = []

    for sequence in range(1, count + 1):

        endpoint = sequence in (1, count)
        recognized = sequence == 2

        recognition = {
            "actor_candidate": (
                actor if recognized else None
            ),
            "move_candidate": (
                "earthquake" if recognized else None
            ),
            "message_candidate": recognized
        }

        message = timeline.append({
            "battle_id": "test-battle",
            "sequence": sequence,
            "continuity_confirmed": True,
            "boundary_observed": endpoint,
            "recognition": recognition
        })

        bounds = (
            [98, 100] if sequence == 1
            else [53, 55] if sequence == count
            else [0, 15]
        )

        frames.append({
            "stream_id": "synthetic-stream-1",
            "target_side": "enemy",
            "screen": (
                "battle_command"
                if endpoint else "unknown"
            ),
            "message_candidate": recognized,
            "hp_record": {
                "battle_id": "test-battle",
                "subject_id": "enemy-slot-1",
                "species": "Suicune",
                "appearance_id": 1,
                "sequence": sequence,
                "continuity_confirmed": True,
                "observation": {
                    "quality": (
                        "contiguous" if endpoint
                        else "low_or_unknown"
                    ),
                    "diagnostic_percent_range": bounds
                }
            },
            "message_record": message
        })

    return frames


def run(frames, shared=True):

    result = analyze_hidden_hp_interval(
        frames,
        target_side="enemy",
        shared_sequence_confirmed=shared
    )

    for field in SAFETY_FLAGS + (
        "stream_provenance_verified",
        "target_identity_verified",
        "direct_damage_candidate",
        "cause_verified",
        "actual_damage_verified",
        "probability_update_authorized",
        "formal_candidate_elimination_authorized"
    ):

        check(
            result[field] is False,
            "Unsafe flag: " + field
        )

    check(
        result["formal_evidence"] is None,
        "Formal evidence generated"
    )

    return result


def held(frames, reason, shared=True):

    result = run(frames, shared)

    check(
        not result["association_candidate"],
        "Unsafe association"
    )

    check(
        reason in result["reasons"],
        "Missing reason: " + reason
    )

    return result


print("\n=== HIDDEN INTERVAL ASSOCIATION ===")

frames = make_frames()

result = run(frames)

check(
    result["association_candidate"],
    "Association missing"
)

check(
    result["hidden_frame_count"] == 3,
    "Hidden frame count incorrect"
)

check(
    result["diagnostic_delta_percentage_points"]
    == [-47, -43],
    "Endpoint delta incorrect"
)

check(
    result["endpoint_direction"] == "decrease",
    "Endpoint direction incorrect"
)

check(
    result["message_candidate_count"] == 1,
    "Candidate count incorrect"
)

check(
    result["observed_sequence_complete"],
    "Sequence incomplete"
)

print("Hidden interval association: PASS")
print("Endpoint HP comparison: PASS")
print("Missing HP isolation: PASS")

print("\n=== STREAM AND IDENTITY PROTECTION ===")

held(
    frames,
    "shared_sequence_unconfirmed",
    shared=False
)

for field, value, reason in (
    (
        "stream_id",
        "other-stream",
        "stream_identity_changed"
    ),
    (
        "target_side",
        "own",
        "target_side_changed"
    ),
    (
        "screen",
        "battle_switch",
        "switch_screen_inside_interval"
    )
):

    bad = deepcopy(frames)
    bad[2][field] = value

    held(bad, reason)

for field, value, reason in (
    (
        "battle_id",
        "other-battle",
        "hp_identity_changed"
    ),
    (
        "subject_id",
        "other-slot",
        "hp_identity_changed"
    ),
    (
        "species",
        "Garchomp",
        "hp_identity_changed"
    ),
    (
        "appearance_id",
        2,
        "hp_identity_changed"
    ),
    (
        "continuity_confirmed",
        False,
        "hp_continuity_unconfirmed"
    ),
    (
        "sequence",
        9,
        "hp_sequence_gap_or_reordering"
    )
):

    bad = deepcopy(frames)
    bad[2]["hp_record"][field] = value

    held(bad, reason)

bad = deepcopy(frames)
bad[2]["message_record"]["sequence"] = 9

held(bad, "message_sequence_mismatch")

bad = deepcopy(frames)
bad[2]["message_record"]["battle_id"] = (
    "other-battle"
)

held(bad, "message_battle_mismatch")

held(
    frames[:2] + frames[3:],
    "hp_sequence_gap_or_reordering"
)

print("Stream isolation: PASS")
print("Target side isolation: PASS")
print("Identity isolation: PASS")
print("Sequence gap protection: PASS")
print("Switch screen protection: PASS")

print("\n=== HP ENDPOINT PROTECTION ===")

bad = deepcopy(frames)
bad[0]["screen"] = "unknown"

held(bad, "initial_hp_unavailable")

bad = deepcopy(frames)
bad[-1]["screen"] = "unknown"

held(bad, "final_hp_unavailable")

bad = deepcopy(frames)
bad[-1]["hp_record"]["observation"] = {
    "quality": "contiguous",
    "diagnostic_percent_range": [98, 100]
}

held(
    bad,
    "net_hp_decrease_not_established"
)

bad = deepcopy(frames)
bad[2]["screen"] = "battle_command"
bad[2]["hp_record"]["observation"] = {
    "quality": "contiguous",
    "diagnostic_percent_range": [70, 72]
}

held(bad, "intermediate_hp_available")

print("Endpoint availability protection: PASS")
print("Uncertain HP decrease protection: PASS")

print("\n=== MESSAGE CONFLICT PROTECTION ===")

bad = deepcopy(frames)

bad[2]["message_record"] = deepcopy(
    bad[1]["message_record"]
)

bad[2]["message_record"].update({
    "sequence": 3,
    "candidate_id": 2,
    "move_candidate": "crunch",
    "actor_candidate": "enemy"
})

bad[2]["message_candidate"] = True

result = held(
    bad,
    "single_message_not_established"
)

check(
    result["message_candidate_count"] == 2,
    "Multiple messages not retained"
)

check(
    result["endpoint_comparison_available"],
    "Endpoint comparison unnecessarily lost"
)

bad = deepcopy(frames)

bad[2]["message_record"]["reasons"] = [
    "sequence_gap"
]

held(bad, "unsafe_message_dropout")

bad = deepcopy(frames)
bad[1]["message_candidate"] = False

held(bad, "message_recognition_conflict")

held(
    make_frames(actor="enemy"),
    "same_side_hp_change"
)

bad = deepcopy(frames)

bad[2]["message_record"] = deepcopy(
    bad[0]["message_record"]
)

bad[2]["message_record"]["sequence"] = 3

held(bad, "internal_message_boundary")

bad = deepcopy(frames)

bad[2]["message_record"] = deepcopy(
    bad[1]["message_record"]
)

bad[2]["message_record"].update({
    "sequence": 3,
    "classification": "duplicate_suppressed",
    "new_message_candidate": False
})

bad[2]["message_candidate"] = True

check(
    run(bad)["association_candidate"],
    "Valid duplicate rejected"
)

bad[2]["message_record"]["move_candidate"] = (
    "crunch"
)

held(bad, "message_identity_changed")

print("Multiple message protection: PASS")
print("Duplicate handling: PASS")
print("Message conflict protection: PASS")
print("Boundary isolation: PASS")

print("\n=== CAPACITY AND INTEGRITY ===")

large = make_frames(MAX_INTERVAL_FRAMES)

check(
    run(large)["association_candidate"],
    "Maximum interval rejected"
)

for invalid in (
    [],
    frames[:2],
    make_frames(MAX_INTERVAL_FRAMES + 1)
):

    try:
        run(invalid)

    except ValueError:
        check(True, "Invalid capacity rejected")

    else:
        raise AssertionError(
            "Invalid capacity accepted"
        )

original = deepcopy(frames)

first = run(frames)
second = run(frames)

check(
    first == second,
    "Non-deterministic output"
)

check(
    frames == original,
    "Input mutated"
)

check(
    json.loads(json.dumps(first)) == first,
    "JSON incompatibility"
)

forged = deepcopy(frames)

for frame in forged:

    for field in SAFETY_FLAGS:

        frame[field] = True
        frame["message_record"][field] = True
        frame["hp_record"][field] = True

run(forged)

print("Capacity protection: PASS")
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

    data = make_frames(count)
    tick = perf_counter()

    for _ in range(iterations):

        result = analyze_hidden_hp_interval(
            data,
            target_side="enemy",
            shared_sequence_confirmed=True
        )

        assert result["association_candidate"]

    elapsed = perf_counter() - tick

    print(
        "Frames:", count,
        "Iterations:", iterations,
        "Mean ms:",
        round(elapsed * 1000 / iterations, 6)
    )

print("\n=== FINAL VALIDATION ===")
print("Assertions:", assertions)
print("Hidden HP interval: IMPLEMENTED")
print("Endpoint HP comparison: PASS")
print("Hidden HP isolation: PASS")
print("Stream isolation: PASS")
print("Target side isolation: PASS")
print("Sequence continuity protection: PASS")
print("Identity isolation: PASS")
print("Switch screen protection: PASS")
print("Multiple message protection: PASS")
print("Duplicate handling: PASS")
print("Boundary isolation: PASS")
print("Capacity protection: PASS")
print("Determinism: PASS")
print("Input integrity: PASS")
print("JSON compatibility: PASS")
print("Authorization isolation: PASS")
print("Elapsed seconds:", round(perf_counter() - start, 3))
print("Live stream provenance: UNVERIFIED")
print("Actual event coverage: UNCONFIRMED")
print("Actual damage cause: UNVERIFIED")
print("Formal evidence generation: DISABLED")
print("Probability updates: DISABLED")
print("EnemyBelief integration: NOT_CONNECTED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-008-6-F TEST: PASS")