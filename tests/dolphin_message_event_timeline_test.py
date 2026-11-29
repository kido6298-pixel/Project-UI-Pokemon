from copy import deepcopy
from time import perf_counter
from PIL import Image
import json

from dolphin_adapter.message_event_timeline import (
    MessageEventTimeline,
    SAFETY_FLAGS
)

from dolphin_adapter.actor_message_recognition import (
    ActorMoveMessageRecognizer
)

assertions = 0


def check(condition, label):

    global assertions

    assert condition, label
    assertions += 1


def frame(
    sequence,
    actor="enemy",
    move="crunch",
    boundary=False,
    continuity=True,
    battle_id="test-battle"
):

    return {
        "battle_id": battle_id,
        "sequence": sequence,
        "continuity_confirmed": continuity,
        "boundary_observed": boundary,
        "recognition": {
            "actor_candidate": actor,
            "move_candidate": move,
            "message_candidate": (
                actor is not None
                and move is not None
            )
        }
    }


def blank(sequence, boundary=False):

    return frame(
        sequence,
        actor=None,
        move=None,
        boundary=boundary
    )


def reject(timeline, record, label):

    before = timeline.snapshot()

    try:
        timeline.append(record)

    except ValueError:
        check(True, label)

    else:
        raise AssertionError(label)

    check(
        timeline.snapshot() == before,
        "Rejected input changed state"
    )


print("\n=== CONTINUOUS MESSAGE TEST ===")

timeline = MessageEventTimeline("test-battle")

first = timeline.append(frame(1))

check(
    first["new_message_candidate"],
    "First candidate missing"
)

for sequence in range(2, 11):

    result = timeline.append(frame(sequence))

    check(
        result["classification"]
        == "duplicate_suppressed",
        "Duplicate not suppressed"
    )

    check(
        result["candidate_id"]
        == first["candidate_id"],
        "Candidate identity changed"
    )

check(
    timeline.snapshot()["total_candidate_count"] == 1,
    "Repeated message counted twice"
)

print("Continuous message suppression: PASS")

print("\n=== RECOGNITION DROPOUT TEST ===")

timeline.append(blank(11))
timeline.append(blank(12))

result = timeline.append(frame(13))

check(
    result["classification"]
    == "duplicate_suppressed",
    "Recognition dropout created new candidate"
)

check(
    timeline.snapshot()["total_candidate_count"] == 1,
    "Dropout split message"
)

print("Recognition dropout protection: PASS")

print("\n=== REPEATED MOVE AFTER BOUNDARY ===")

result = timeline.append(
    blank(14, boundary=True)
)

check(
    result["classification"]
    == "diagnostic_boundary",
    "Boundary missing"
)

check(
    result["boundary_verified"] is False,
    "External boundary promoted to verified"
)

result = timeline.append(frame(15))

check(
    result["new_message_candidate"],
    "Repeated move incorrectly suppressed"
)

check(
    result["candidate_id"] == 2,
    "Repeated move identity incorrect"
)

print("Repeated move separation: PASS")

print("\n=== UNCONFIRMED MESSAGE CHANGE ===")

result = timeline.append(
    frame(16, move="earthquake")
)

check(
    result["classification"] == "held",
    "Unconfirmed message change accepted"
)

check(
    timeline.snapshot()["continuity_broken"],
    "Continuity uncertainty not recorded"
)

result = timeline.append(
    frame(17, move="earthquake")
)

check(
    result["classification"] == "held",
    "Uncertain message promoted"
)

timeline.append(
    blank(18, boundary=True)
)

result = timeline.append(
    frame(19, move="earthquake")
)

check(
    result["new_message_candidate"],
    "Recovery after boundary failed"
)

print("Unconfirmed message change protection: PASS")

print("\n=== SEQUENCE GAP TEST ===")

result = timeline.append(frame(22))

check(
    result["classification"] == "held",
    "Sequence gap accepted"
)

check(
    "sequence_gap" in result["reasons"],
    "Sequence gap not recorded"
)

result = timeline.append(frame(23))

check(
    result["classification"] == "held",
    "Gap uncertainty lost"
)

timeline.append(
    blank(24, boundary=True)
)

result = timeline.append(frame(25))

check(
    result["new_message_candidate"],
    "Boundary recovery failed"
)

result = timeline.append(
    frame(26, continuity=False)
)

check(
    result["classification"] == "held",
    "Unconfirmed continuity accepted"
)

print("Continuity protection: PASS")

print("\n=== IDENTITY AND INPUT GUARDS ===")

reject(
    timeline,
    frame(27, battle_id="other-battle"),
    "Foreign battle accepted"
)

reject(
    timeline,
    frame(26),
    "Duplicate sequence accepted"
)

reject(
    timeline,
    frame(25),
    "Reverse sequence accepted"
)

reject(
    timeline,
    frame(27, boundary=True),
    "Active message boundary accepted"
)

reject(
    timeline,
    frame(27, actor="invalid"),
    "Invalid actor accepted"
)

reject(
    timeline,
    frame(27, move=None),
    "Actor without move accepted"
)

bad = frame(27)
bad["recognition"]["message_candidate"] = False

reject(
    timeline,
    bad,
    "Inconsistent candidate accepted"
)

bad = frame(27)
bad["sequence"] = True

reject(
    timeline,
    bad,
    "Boolean sequence accepted"
)

print("Invalid input and battle isolation: PASS")

print("\n=== AUTHORIZATION ISOLATION ===")

timeline = MessageEventTimeline("test-battle")

record = frame(1)

for field in SAFETY_FLAGS:
    record["recognition"][field] = True

original = deepcopy(record)

result = timeline.append(record)

check(
    record == original,
    "Input mutated"
)

for field in SAFETY_FLAGS:

    check(
        result[field] is False,
        "Unsafe authorization: " + field
    )

    check(
        timeline.snapshot()[field] is False,
        "Unsafe snapshot: " + field
    )

result["candidate_id"] = 999

check(
    timeline.snapshot()["candidates"][0][
        "candidate_id"
    ] == 1,
    "Returned result mutated internal state"
)

snapshot = timeline.snapshot()
snapshot["records"].clear()

check(
    timeline.snapshot()["record_count"] == 1,
    "Snapshot mutated internal state"
)

print("Authorization and copy isolation: PASS")

print("\n=== REAL RECOGNIZER INTERFACE ===")

recognizer = ActorMoveMessageRecognizer()

recognition = recognizer.recognize(
    Image.new("RGB", (1000, 800))
)

timeline = MessageEventTimeline("test-battle")

result = timeline.append({
    "battle_id": "test-battle",
    "sequence": 1,
    "continuity_confirmed": True,
    "boundary_observed": False,
    "recognition": recognition
})

check(
    result["classification"] == "held",
    "Blank recognition generated candidate"
)

check(
    timeline.snapshot()["total_candidate_count"] == 0,
    "Blank image counted"
)

print("Existing recognizer interface: PASS")

print("\n=== CAPACITY AND DETERMINISM ===")

start = perf_counter()


def stress():

    timeline = MessageEventTimeline(
        "test-battle",
        max_records=64
    )

    for sequence in range(1, 10001):

        if sequence % 5 == 0:

            record = blank(
                sequence,
                boundary=True
            )

        else:

            record = frame(sequence)

        timeline.append(record)

    return timeline.snapshot()


first = stress()
second = stress()

check(first == second, "Non-deterministic timeline")

check(
    first["record_count"] == 64,
    "Record capacity exceeded"
)

check(
    first["retained_candidate_count"] == 64,
    "Candidate capacity exceeded"
)

check(
    first["total_candidate_count"] == 2000,
    "Candidate count incorrect"
)

check(
    first["duplicate_count"] == 6000,
    "Duplicate count incorrect"
)

check(
    first["held_count"] == 0,
    "Unexpected held records"
)

check(
    json.loads(json.dumps(first)) == first,
    "JSON compatibility failure"
)

print("\n=== FINAL VALIDATION ===")
print("Assertions:", assertions)
print("Message event timeline: IMPLEMENTED")
print("Continuous message suppression: PASS")
print("Recognition dropout protection: PASS")
print("Repeated move separation: PASS")
print("Unconfirmed message change protection: PASS")
print("Sequence gap protection: PASS")
print("Battle identity isolation: PASS")
print("Invalid input atomicity: PASS")
print("Authorization isolation: PASS")
print("Existing recognizer interface: PASS")
print("Stress frames per run: 10000")
print("Diagnostic candidates:", first["total_candidate_count"])
print("Duplicates suppressed:", first["duplicate_count"])
print("Record capacity: 64/64 PASS")
print("Deterministic results: PASS")
print("JSON compatibility: PASS")
print("Elapsed seconds:", round(perf_counter() - start, 3))
print("Actual message boundary recognition: NOT_CONNECTED")
print("Actual event coverage: UNCONFIRMED")
print("Formal event generation: DISABLED")
print("EnemyBelief integration: NOT_CONNECTED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-008-4-A TEST: PASS")