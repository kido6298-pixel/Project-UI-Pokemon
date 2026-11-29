from copy import deepcopy
from hashlib import sha256
from pathlib import Path
from statistics import median
from unittest.mock import patch
from PIL import Image
import json
import os
import time

from dolphin_adapter.observation_envelope import (
    create_observation_envelope,
    validate_observation_envelope,
    SAFETY_FLAGS,
)

from dolphin_adapter.observation_transaction import (
    TransactionalObservationEventBridge,
    TransactionalObservationProcessor,
)

from dolphin_adapter.observation_event_bridge import (
    ObservationEventBridge,
)

START = time.perf_counter()
ASSERTIONS = 0


def check(condition):
    global ASSERTIONS
    assert condition
    ASSERTIONS += 1


def reject(function, expected=ValueError):
    global ASSERTIONS

    try:
        function()
    except expected:
        ASSERTIONS += 1
        return

    raise AssertionError("Expected exception not raised")


def make(
    sequence,
    *,
    hp=None,
    screen="battle_command",
    actor=None,
    move=None,
    continuity=True,
    **changes,
):
    values = {
        "battle_id": "battle-1",
        "stream_id": "stream-1",
        "sequence": sequence,
        "image_sha256": sha256(
            str(sequence).encode()
        ).hexdigest(),
        "screen": screen,
        "continuity_confirmed": continuity,
        "enemy_species": "Garchomp",
        "enemy_subject_id": "enemy-episode-1",
        "enemy_appearance_id": 1,
        "enemy_current_hp_range": hp,
        "actor_candidate": actor,
        "move_candidate": move,
    }

    return create_observation_envelope(
        **{**values, **changes}
    )


def hidden(sequence):
    return make(
        sequence,
        screen="unknown",
        actor="own",
        move="earthquake",
    )


def safety(value):
    if isinstance(value, dict):
        for key, item in value.items():
            if key in SAFETY_FLAGS:
                check(item is False)

            if key in (
                "formal_event_authorized",
                "direct_damage_candidate",
                "actual_damage_verified",
                "cause_verified",
                "damage_verified",
                "move_execution_verified",
            ):
                check(item is False)

            if key == "formal_evidence":
                check(item is None)

            safety(item)

    elif isinstance(value, list):
        for item in value:
            safety(item)


b = TransactionalObservationEventBridge(
    "battle-1", "stream-1"
)

control = ObservationEventBridge(
    "battle-1", "stream-1"
)

frames = [
    make(1, hp=[98, 100], continuity=False),
    make(2, hp=[98, 100]),
    make(3, hp=[98, 100]),
    hidden(4),
    hidden(5),
    hidden(6),
]

for frame in frames:
    check(b.append(frame) == control.append(frame))

check(b.snapshot() == control.snapshot())

before = b.snapshot()
final = make(7, hp=[53, 55])

with patch(
    "dolphin_adapter.observation_event_bridge."
    "analyze_hidden_hp_interval",
    side_effect=RuntimeError("Injected interval failure"),
):
    reject(lambda: b.append(final), RuntimeError)

check(b.snapshot() == before)

result = b.append(final)
expected = control.append(final)

check(result == expected)
check(b.snapshot() == control.snapshot())

check(
    result["hidden_interval"]["association_candidate"]
    is True
)

check(
    result["hidden_interval"]
    ["diagnostic_delta_percentage_points"]
    == [-47, -43]
)

check(b.snapshot()["association_count"] == 1)

safety(result)

print("Interval failure rollback: PASS")
print("Same-frame retry equivalence: PASS")
print("Duplicate association prevention: PASS")

before = b.snapshot()

for invalid in (
    make(7),
    make(6),
    make(8, battle_id="foreign"),
    make(8, stream_id="foreign"),
):
    reject(lambda: b.append(invalid))
    check(b.snapshot() == before)

print("Invalid input state isolation: PASS")

# Inject failure after all bridge state has been updated.
original_append = ObservationEventBridge.append


def fail_after_commit(self, observation):
    original_append(self, observation)
    raise RuntimeError("Injected post-commit failure")


next_frame = make(8, hp=[50, 52])

with patch.object(
    ObservationEventBridge,
    "append",
    fail_after_commit,
):
    reject(lambda: b.append(next_frame), RuntimeError)

check(b.snapshot() == before)

check(
    b.append(next_frame)
    == control.append(next_frame)
)

check(b.snapshot() == control.snapshot())

print("Post-commit failure rollback: PASS")

# Full image processing transaction.
processor = TransactionalObservationProcessor(
    "image-battle", "image-stream"
)

reference = TransactionalObservationProcessor(
    "image-battle", "image-stream"
)

blank = Image.new("RGB", (1000, 800))
original_pixels = blank.tobytes()

first = processor.observe_image(blank, sequence=1)

check(
    first == reference.observe_image(blank, sequence=1)
)

before = processor.snapshot()

with patch.object(
    ObservationEventBridge,
    "append",
    fail_after_commit,
):
    reject(
        lambda: processor.observe_image(
            blank, sequence=2
        ),
        RuntimeError,
    )

check(processor.snapshot() == before)

second = processor.observe_image(blank, sequence=2)

check(
    second == reference.observe_image(blank, sequence=2)
)

check(processor.snapshot() == reference.snapshot())

check(blank.tobytes() == original_pixels)

print("Tracker and event atomic rollback: PASS")
print("Full processor retry equivalence: PASS")

before = processor.snapshot()

for invalid in (-1, True, 2, 1, 2**53):
    reject(
        lambda: processor.observe_image(
            blank, sequence=invalid
        )
    )

    check(processor.snapshot() == before)

reject(
    lambda: processor.observe_image(
        Image.new("RGB", (999, 800)),
        sequence=3,
    )
)

check(processor.snapshot() == before)

print("Invalid image transaction isolation: PASS")


def mismatched_event(self, observation):
    result = original_append(self, observation)
    result["image_sha256"] = "b" * 64
    return result


with patch.object(
    ObservationEventBridge,
    "append",
    mismatched_event,
):
    reject(
        lambda: processor.observe_image(
            blank, sequence=3
        )
    )

check(processor.snapshot() == before)

third = processor.observe_image(blank, sequence=3)

check(
    third == reference.observe_image(blank, sequence=3)
)

check(processor.snapshot() == reference.snapshot())

print("Capture binding conflict rollback: PASS")

# Returned results and snapshots must not alias state.
before = processor.snapshot()

third["observation"]["enemy"]["species"] = "Modified"

copy = processor.snapshot()
copy["identity_tracker"]["session"]["records"].clear()

check(processor.snapshot() == before)

check(
    json.loads(json.dumps(before, allow_nan=False))
    == before
)

safety(before)

print("Output copy isolation: PASS")
print("Snapshot JSON compatibility: PASS")

# Saved image regression.
audit_path = Path(os.environ["BI009_AUDIT_PATH"])

audit = json.loads(
    audit_path.read_text(encoding="utf-8-sig")
)

records = audit["records"]
check(len(records) == 460)

processor = TransactionalObservationProcessor(
    "saved-image-audit",
    "unordered-inventory",
)

messages = 0
current_hp = 0
associations = 0
events = 0
boundaries = 0
links = 0
timings = []

for index, row in enumerate(records):

    path = Path(row["path"])

    check(
        sha256(path.read_bytes()).hexdigest()
        == row["sha256"]
    )

    with Image.open(path) as opened:
        image = opened.convert("RGB")

    pixels = image.tobytes()

    start = time.perf_counter()

    result = processor.observe_image(
        image,
        sequence=index,
        continuity_confirmed=False,
    )

    timings.append(
        (time.perf_counter() - start) * 1000
    )

    observation = result["observation"]
    event = result["event"]

    check(validate_observation_envelope(observation))
    check(observation["screen"] == row["screen"])

    check(
        observation["message"]["message_candidate"]
        == row["message_candidate"]
    )

    check(
        result["image_sha256"]
        == event["image_sha256"]
        == observation["capture"]["image_sha256"]
    )

    check(result["sequence"] == index)
    check(event["session_linked"] is False)
    check(event["hp_transition"] is None)
    check(event["hidden_interval"] is None)

    check(
        observation["enemy"]["reference_is_stale"]
        is False
    )

    links += int(event["session_linked"])

    events += int(
        event["message_event"]["new_message_candidate"]
    )

    boundaries += int(
        event["boundary"]["boundary_observed"]
    )

    associations += int(
        event["hidden_interval"] is not None
    )

    if observation["message"]["message_candidate"]:
        messages += 1

        check(
            observation["enemy"]["current_hp_range"]
            is None
        )

    if observation["enemy"]["current_hp_range"] is not None:
        current_hp += 1

    for flag in SAFETY_FLAGS:
        check(result[flag] is False)

    safety(result)

    check(
        json.loads(json.dumps(result, allow_nan=False))
        == result
    )

    check(image.tobytes() == pixels)

    check(
        sha256(path.read_bytes()).hexdigest()
        == row["sha256"]
    )

check(messages == 10)
check(current_hp == 89)
check(associations == 0)
check(events == 0)
check(boundaries == 0)
check(links == 0)

snapshot = processor.snapshot()

check(
    snapshot["identity_tracker"]["session"]["total_records"]
    == 460
)

check(snapshot["event_bridge"]["total_records"] == 460)

check(
    snapshot["identity_tracker"]["session"]["retained_records"]
    == 120
)

check(snapshot["event_bridge"]["association_count"] == 0)

safety(snapshot)

ordered = sorted(timings)
p95 = ordered[int((len(ordered) - 1) * 0.95)]

print("\n=== FINAL VALIDATION ===")
print("Assertions:", ASSERTIONS)
print("Interval failure rollback: PASS")
print("Post-commit failure rollback: PASS")
print("Tracker and event atomic rollback: PASS")
print("Same-frame retry equivalence: PASS")
print("Duplicate association prevention: PASS")
print("Invalid input state isolation: PASS")
print("Capture binding conflict rollback: PASS")
print("Output copy isolation: PASS")
print("JSON compatibility: PASS")
print("Real image regression: 460/460 PASS")
print("Enemy current HP candidates:", current_hp)
print("Message image protection: 10/10 PASS")
print("Unordered session links:", links)
print("Unordered new events:", events)
print("Unordered boundaries:", boundaries)
print("Unordered associations:", associations)
print("Authorization isolation: PASS")
print("Pipeline p50 ms:", round(median(timings), 4))
print("Pipeline p95 ms:", round(p95, 4))
print("Elapsed seconds:", round(time.perf_counter() - START, 3))
print("Actual identity verification: UNVERIFIED")
print("Live capture provenance: UNVERIFIED")
print("Formal inference: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-009-3-E TEST: PASS")
