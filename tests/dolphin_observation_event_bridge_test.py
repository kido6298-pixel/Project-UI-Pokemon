from copy import deepcopy
from hashlib import sha256
from pathlib import Path
from statistics import median
from PIL import Image
import json
import os
import time

from dolphin_adapter.observation_envelope import (
    create_observation_envelope,
    SAFETY_FLAGS,
)

from dolphin_adapter.observation_identity_tracker import (
    ObservationIdentityTracker,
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


def reject(function):
    global ASSERTIONS

    try:
        function()
    except ValueError:
        ASSERTIONS += 1
        return

    raise AssertionError("Invalid input accepted")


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


def bridge(**options):
    return ObservationEventBridge(
        "battle-1", "stream-1", **options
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


def append(b, observation):
    original = deepcopy(observation)

    result = b.append(observation)

    check(observation == original)

    for flag in SAFETY_FLAGS:
        check(result[flag] is False)

    check(result["formal_evidence"] is None)

    safety(result)

    check(
        json.loads(json.dumps(result, allow_nan=False))
        == result
    )

    return result


def prepare(b):
    append(b, make(1, hp=[98, 100], continuity=False))
    append(b, make(2, hp=[98, 100]))
    result = append(b, make(3, hp=[98, 100]))

    check(
        result["message_event"]["classification"]
        == "diagnostic_boundary"
    )


def hidden(sequence, actor="own", move="earthquake", **changes):
    values = {
        "screen": "unknown",
        "actor": actor,
        "move": move,
    }

    return make(sequence, **{**values, **changes})


b = bridge()
prepare(b)

first = append(b, hidden(4))
duplicate = append(b, hidden(5))

check(
    first["message_event"]["classification"]
    == "new_diagnostic_candidate"
)

check(
    duplicate["message_event"]["classification"]
    == "duplicate_suppressed"
)

append(b, hidden(6))

restored = append(b, make(7, hp=[53, 55]))

association = restored["hidden_interval"]

check(association is not None)
check(association["association_candidate"] is True)

check(
    association["classification"]
    == "hidden_interval_temporal_association_candidate"
)

check(
    association["diagnostic_delta_percentage_points"]
    == [-47, -43]
)

check(association["message_candidate_count"] == 1)
check(association["hidden_frame_count"] == 3)
check(association["direct_damage_candidate"] is False)
check(b.snapshot()["association_count"] == 1)

print("Hidden HP interval association: PASS")
print("Message duplicate suppression: PASS")
print("Diagnostic delta: [-47, -43]")

# Adjacent available HP values remain diagnostic only.
b = bridge()

append(b, make(1, hp=[98, 100], continuity=False))

result = append(b, make(2, hp=[53, 55]))

check(
    result["hp_transition"]["classification"]
    == "decrease"
)

check(result["hidden_interval"] is None)

print("Adjacent HP comparison: PASS")

cases = (
    (
        "same_side_message",
        [hidden(4, actor="enemy")],
        make(5, hp=[53, 55]),
    ),
    (
        "second_move",
        [hidden(4), hidden(5, move="crunch")],
        make(6, hp=[53, 55]),
    ),
    (
        "sequence_gap",
        [hidden(5)],
        make(6, hp=[53, 55]),
    ),
    (
        "continuity_lost",
        [hidden(4, continuity=False)],
        make(5, hp=[53, 55]),
    ),
    (
        "identity_changed",
        [hidden(4, enemy_appearance_id=2)],
        make(5, hp=[53, 55]),
    ),
    (
        "switch_screen",
        [make(4, screen="battle_switch")],
        make(5, hp=[53, 55]),
    ),
    (
        "no_decrease",
        [hidden(4)],
        make(5, hp=[98, 100]),
    ),
    (
        "overlapping_ranges",
        [hidden(4)],
        make(5, hp=[97, 99]),
    ),
    (
        "screen_message_conflict",
        [make(
            4,
            actor="own",
            move="earthquake",
        )],
        make(5, hp=[53, 55]),
    ),
    (
        "partial_message",
        [hidden(4, actor=None)],
        make(5, hp=[53, 55]),
    ),
    (
        "identity_missing",
        [hidden(
            4,
            enemy_species=None,
            enemy_subject_id=None,
            enemy_appearance_id=None,
        )],
        make(5, hp=[53, 55]),
    ),
)

for name, frames, final in cases:
    b = bridge()
    prepare(b)

    for frame in frames:
        append(b, frame)

    result = append(b, final)

    association = result["hidden_interval"]

    check(
        association is None
        or association["association_candidate"] is False
    )

    check(b.snapshot()["association_count"] == 0)

    print("Held:", name, "PASS")

b = bridge(max_frames=4)
prepare(b)

for sequence in (4, 5, 6):
    result = append(b, hidden(sequence))

check(result["interval_overflow"] is True)
check(result["interval_frame_count"] == 0)

result = append(b, make(7, hp=[53, 55]))

check(result["hidden_interval"] is None)
check(b.snapshot()["overflow_count"] == 1)

print("Interval capacity protection: PASS")

b = bridge()
prepare(b)

before = b.snapshot()

for invalid in (
    make(3),
    make(2),
    make(4, battle_id="foreign"),
    make(4, stream_id="foreign"),
):
    reject(lambda: b.append(invalid))
    check(b.snapshot() == before)

for invalid in (0, 2, True, 121, 3.5):
    reject(lambda: bridge(max_frames=invalid))

print("Invalid input isolation: PASS")

b = bridge()
other = bridge()

for sequence in range(1, 31):
    frame = make(
        sequence,
        hp=[50, 55],
        continuity=False,
    )

    first = append(b, frame)
    second = append(other, frame)

    check(first == second)

check(b.snapshot() == other.snapshot())

print("Determinism: PASS")

audit_path = Path(os.environ["BI009_AUDIT_PATH"])
audit = json.loads(audit_path.read_text(encoding="utf-8-sig"))

records = audit["records"]
check(len(records) == 460)

tracker = ObservationIdentityTracker(
    "saved-image-audit",
    "unordered-inventory",
)

b = ObservationEventBridge(
    "saved-image-audit",
    "unordered-inventory",
)

messages = 0
current_hp = 0
new_events = 0
boundaries = 0
associations = 0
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

    original = image.tobytes()

    start = time.perf_counter()

    tracked = tracker.observe_image(
        image,
        sequence=index,
        continuity_confirmed=False,
    )

    observation = tracked["session_record"]["observation"]

    result = append(b, observation)

    timings.append(
        (time.perf_counter() - start) * 1000
    )

    check(observation["screen"] == row["screen"])

    check(
        observation["message"]["message_candidate"]
        == row["message_candidate"]
    )

    check(
        result["image_sha256"]
        == observation["capture"]["image_sha256"]
    )

    check(result["session_linked"] is False)
    check(result["hp_transition"] is None)
    check(result["hidden_interval"] is None)

    links += int(result["session_linked"])

    new_events += int(
        result["message_event"]["new_message_candidate"]
    )

    boundaries += int(
        result["boundary"]["boundary_observed"]
    )

    associations += int(
        result["hidden_interval"] is not None
    )

    if observation["message"]["message_candidate"]:
        messages += 1

        check(
            observation["enemy"]["current_hp_range"]
            is None
        )

    if observation["enemy"]["current_hp_range"] is not None:
        current_hp += 1

    check(image.tobytes() == original)

    check(
        sha256(path.read_bytes()).hexdigest()
        == row["sha256"]
    )

check(messages == 10)
check(current_hp == 89)
check(new_events == 0)
check(boundaries == 0)
check(associations == 0)
check(links == 0)

snapshot = b.snapshot()

check(snapshot["total_records"] == 460)
check(snapshot["association_count"] == 0)
check(snapshot["interval_frame_count"] == 0)

safety(snapshot)

ordered = sorted(timings)
p95 = ordered[int((len(ordered) - 1) * 0.95)]

print("\n=== FINAL VALIDATION ===")
print("Assertions:", ASSERTIONS)
print("Message event integration: PASS")
print("Hidden HP interval association: PASS")
print("Adjacent HP comparison: PASS")
print("Duplicate suppression: PASS")
print("Negative scenarios: 11/11 PASS")
print("Interval capacity protection: PASS")
print("Invalid input isolation: PASS")
print("Determinism: PASS")
print("JSON compatibility: PASS")
print("Real image regression: 460/460 PASS")
print("Message image protection: 10/10 PASS")
print("Enemy current HP candidates:", current_hp)
print("Unordered session links:", links)
print("Unordered new events:", new_events)
print("Unordered boundaries:", boundaries)
print("Unordered associations:", associations)
print("Authorization isolation: PASS")
print("Pipeline p50 ms:", round(median(timings), 4))
print("Pipeline p95 ms:", round(p95, 4))
print("Elapsed seconds:", round(time.perf_counter() - START, 3))
print("Actual damage verification: UNVERIFIED")
print("Actual identity verification: UNVERIFIED")
print("Live capture provenance: UNVERIFIED")
print("Event coverage: UNVERIFIED")
print("Formal inference: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-009-3-D TEST: PASS")
