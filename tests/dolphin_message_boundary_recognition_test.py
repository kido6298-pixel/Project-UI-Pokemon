from pathlib import Path
from hashlib import sha256
from copy import deepcopy
from PIL import Image
from time import perf_counter
import json
import os

from dolphin_adapter.message_boundary_recognition import (
    classify_boundary_screen,
    MessageBoundaryDetector,
    DiagnosticMessageObserver
)

from dolphin_adapter.message_event_timeline import (
    SAFETY_FLAGS
)

from dolphin_adapter.battle_state import read_battle_state

from dolphin_adapter.actor_message_recognition import (
    ActorMoveMessageRecognizer
)

start = perf_counter()
assertions = 0


def check(condition, label):

    global assertions

    assert condition, label
    assertions += 1


def recognition(actor=None, move=None):

    return {
        "actor_candidate": actor,
        "move_candidate": move,
        "message_candidate": (
            actor is not None
            and move is not None
        )
    }


def frame(
    sequence,
    screen="battle_command",
    actor=None,
    move=None,
    continuity=True
):

    return {
        "battle_id": "test-battle",
        "sequence": sequence,
        "continuity_confirmed": continuity,
        "boundary_observed": False,
        "state": {"screen": screen},
        "recognition": recognition(actor, move)
    }


print("\n=== STABLE COMMAND SCREEN ===")

detector = MessageBoundaryDetector("test-battle")

first = detector.append(frame(1))
second = detector.append(frame(2))

check(
    first["boundary_observed"] is False,
    "Single frame accepted"
)

check(
    second["boundary_observed"] is True,
    "Stable boundary missing"
)

for sequence in range(3, 11):

    result = detector.append(frame(sequence))

    check(
        result["boundary_observed"] is False,
        "Duplicate boundary"
    )

check(
    detector.snapshot()["boundary_count"] == 1,
    "Boundary counted twice"
)

print("Stable screen and duplicate protection: PASS")

print("\n=== UNKNOWN SCREEN PROTECTION ===")

detector.append(frame(11, screen="unknown"))
detector.append(frame(12))
result = detector.append(frame(13))

check(
    result["boundary_observed"] is False,
    "Unknown screen reopened boundary"
)

detector.append(frame(14, screen="battle_move"))
detector.append(frame(15))
result = detector.append(frame(16))

check(
    result["boundary_observed"] is True,
    "New command interval not recognized"
)

print("Boundary rearming protection: PASS")

print("\n=== GAP AND CONFLICT PROTECTION ===")

detector = MessageBoundaryDetector("test-battle")

detector.append(frame(1))

result = detector.append(frame(3))

check(
    result["boundary_observed"] is False,
    "Gap accepted"
)

check(
    result["stable_command_frames"] == 0,
    "Gap did not reset stability"
)

detector.append(frame(4))

result = detector.append(
    frame(5, actor="enemy", move="crunch")
)

check(
    result["message_conflict"] is True,
    "Conflict missing"
)

check(
    result["boundary_observed"] is False,
    "Conflict accepted"
)

result = detector.append(frame(6))

check(
    result["boundary_observed"] is False,
    "Conflict did not reset stability"
)

result = detector.append(
    frame(7, continuity=False)
)

check(
    result["stable_command_frames"] == 0,
    "Unconfirmed continuity accepted"
)

detector.append(frame(8))
result = detector.append(frame(9))

check(
    result["boundary_observed"] is True,
    "Stability recovery failed"
)

print("Gap and conflict protection: PASS")

print("\n=== TIMELINE INTEGRATION ===")

observer = DiagnosticMessageObserver(
    "test-battle"
)


def observe(
    sequence,
    screen,
    actor=None,
    move=None,
    continuity=True
):

    return observer.append_observation(
        sequence,
        {"screen": screen},
        recognition(actor, move),
        continuity_confirmed=continuity
    )


result = observe(
    1, "unknown", "enemy", "crunch"
)

check(
    result["message_event"]["new_message_candidate"],
    "First message missing"
)

result = observe(
    2, "unknown", "enemy", "crunch"
)

check(
    result["message_event"]["classification"]
    == "duplicate_suppressed",
    "Duplicate message accepted"
)

observe(3, "unknown")

result = observe(
    4, "unknown", "enemy", "crunch"
)

check(
    result["message_event"]["classification"]
    == "duplicate_suppressed",
    "Unknown frame split message"
)

observe(5, "battle_command")
result = observe(6, "battle_command")

check(
    result["message_event"]["classification"]
    == "diagnostic_boundary",
    "Boundary not delivered to timeline"
)

result = observe(
    7, "unknown", "enemy", "crunch"
)

check(
    result["message_event"]["new_message_candidate"],
    "Repeated move not recognized"
)

check(
    observer.snapshot()["timeline"][
        "total_candidate_count"
    ] == 2,
    "Incorrect candidate count"
)

result = observe(
    8, "unknown", "own", "earthquake"
)

check(
    result["message_event"]["classification"]
    == "held",
    "Unverified same-turn transition accepted"
)

print("Timeline integration: PASS")

print("\n=== INVALID INPUT ATOMICITY ===")

detector = MessageBoundaryDetector("test-battle")
detector.append(frame(1))

invalid = [
    frame(1),
    frame(0),
    {
        **frame(2),
        "battle_id": "other-battle"
    },
    {
        **frame(2),
        "boundary_observed": True
    },
    {
        **frame(2),
        "state": None
    }
]

for record in invalid:

    before = detector.snapshot()

    try:
        detector.append(record)

    except ValueError:
        check(True, "Invalid input rejected")

    else:
        raise AssertionError("Invalid input accepted")

    check(
        detector.snapshot() == before,
        "Invalid input changed state"
    )

print("Invalid input atomicity: PASS")

print("\n=== SAVED COMMAND IMAGE REGRESSION ===")

root = Path(os.environ["BI008_OUTPUT"])

audit = json.loads(
    (root / "boundary_full_audit.json").read_text(
        encoding="utf-8"
    )
)

commands = [
    row for row in audit["records"]
    if row["screen"] == "battle_command"
]

check(
    len(commands) == 45,
    "Unexpected command fixture count"
)

recognizer = ActorMoveMessageRecognizer()

for row in commands:

    path = Path(row["path"])

    check(
        sha256(path.read_bytes()).hexdigest()
        == row["sha256"],
        "Source image changed"
    )

    with Image.open(path) as source:
        image = source.convert("RGB")

    original = image.tobytes()

    state = read_battle_state(image)
    message = recognizer.recognize(image)

    result = classify_boundary_screen(
        state,
        message
    )

    check(
        result["command_screen_candidate"],
        "Command screen not recognized"
    )

    check(
        not result["message_conflict"],
        "Unexpected message conflict"
    )

    check(
        result["boundary_verified"] is False,
        "Unverified boundary promoted"
    )

    check(
        image.tobytes() == original,
        "Input image changed"
    )

    for field in SAFETY_FLAGS:

        check(
            result[field] is False,
            "Unsafe flag: " + field
        )

print("Saved command image regression: 45/45 PASS")

print("\n=== UNORDERED IMAGE PROTECTION ===")

observer = DiagnosticMessageObserver("unordered")

for sequence, row in enumerate(commands, 1):

    with Image.open(row["path"]) as source:
        image = source.convert("RGB")

    result = observer.observe_image(
        sequence,
        image
    )

    check(
        result["boundary"]["boundary_observed"] is False,
        "Unordered images generated boundary"
    )

    check(
        result["message_event"][
            "new_message_candidate"
        ] is False,
        "Unordered images generated event"
    )

    for field in SAFETY_FLAGS:

        check(
            result[field] is False,
            "Unsafe observer flag: " + field
        )

check(
    observer.snapshot()["boundary"]["boundary_count"] == 0,
    "Unordered image boundary counted"
)

check(
    json.loads(
        json.dumps(observer.snapshot())
    ) == observer.snapshot(),
    "JSON incompatibility"
)

print("\n=== FINAL VALIDATION ===")
print("Assertions:", assertions)
print("Boundary recognition module: IMPLEMENTED")
print("Existing screen recognition: REUSED")
print("Stable command screen requirement: PASS")
print("Boundary duplicate protection: PASS")
print("Unknown screen protection: PASS")
print("Sequence gap protection: PASS")
print("Screen message conflict protection: PASS")
print("Invalid input atomicity: PASS")
print("Timeline integration: PASS")
print("Saved command image regression: 45/45 PASS")
print("Unordered image protection: 45/45 PASS")
print("JSON compatibility: PASS")
print("Actual boundary calibration: UNVERIFIED")
print("Same-turn message transitions: HELD")
print("Event coverage: UNCONFIRMED")
print("Formal event generation: DISABLED")
print("EnemyBelief integration: NOT_CONNECTED")
print("Elapsed seconds:", round(perf_counter() - start, 3))
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-008-4-D TEST: PASS")