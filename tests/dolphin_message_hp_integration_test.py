"""Cross-module diagnostic integration regression.

Synthetic continuity is never promoted to verified
live capture provenance.
"""

from pathlib import Path
from copy import deepcopy
from collections import Counter
from hashlib import sha256
from time import perf_counter
from PIL import Image
import json
import os

from dolphin_adapter.battle_state import (
    read_battle_state
)

from dolphin_adapter.hp_observation import (
    observe_enemy_hp
)

from dolphin_adapter.hp_visibility_gate import (
    HPVisibilityTracker
)

from dolphin_adapter.message_boundary_recognition import (
    DiagnosticMessageObserver
)

from dolphin_adapter.hidden_hp_interval import (
    analyze_hidden_hp_interval
)

from dolphin_adapter.message_hp_window import (
    associate_message_hp_window
)

from dolphin_adapter.message_event_timeline import (
    SAFETY_FLAGS
)

from dolphin_adapter.hp_inference_bridge import (
    build_hp_inference_diagnostic
)

start = perf_counter()
assertions = 0


def check(condition, label):

    global assertions

    assert condition, label
    assertions += 1


def safety(result):

    for field in SAFETY_FLAGS:

        if field in result:

            check(
                result[field] is False,
                "Unsafe flag: " + field
            )

    for field in (
        "probability_update_authorized",
        "formal_candidate_elimination_authorized",
        "formal_evidence_authorized",
        "cause_verified",
        "actual_damage_verified",
        "stream_provenance_verified",
        "target_identity_verified"
    ):

        if field in result:

            check(
                result[field] is False,
                "Unsafe evidence: " + field
            )

    if "formal_evidence" in result:

        check(
            result["formal_evidence"] is None,
            "Formal evidence generated"
        )


def recognition(actor=None, move=None):

    return {
        "actor_candidate": actor,
        "move_candidate": move,
        "message_candidate": (
            actor is not None
            and move is not None
        )
    }


def hp_record(
    sequence,
    bounds,
    *,
    quality="contiguous",
    continuity=True,
    appearance=1
):

    return {
        "battle_id": "integration-battle",
        "subject_id": "enemy-slot-1",
        "species": "Suicune",
        "appearance_id": appearance,
        "sequence": sequence,
        "continuity_confirmed": continuity,
        "observation": {
            "quality": quality,
            "diagnostic_percent_range": bounds
        }
    }


def build_interval(
    *,
    second_move=False,
    gap=False,
    switch=False,
    appearance_change=False,
    actor="own",
    final_bounds=None
):

    observer = DiagnosticMessageObserver(
        "integration-battle",
        stable_frames=2
    )

    tracker = HPVisibilityTracker()

    frames = []
    tracked = []

    specifications = [
        ("battle_command", [98, 100], None, None),
        ("battle_command", [98, 100], None, None),
        ("unknown", [0, 15], actor, "earthquake"),
        ("unknown", [0, 15], actor, "earthquake"),
        ("unknown", [0, 15], None, None),
        ("unknown", [0, 15], None, None),
        (
            "battle_command",
            final_bounds or [53, 55],
            None,
            None
        )
    ]

    for index, specification in enumerate(
        specifications, 1
    ):

        screen, bounds, who, move = specification

        if second_move and index == 5:
            who, move = "enemy", "crunch"

        if switch and index == 5:
            screen = "battle_switch"

        sequence = index

        if gap and index >= 5:
            sequence += 1

        continuity = not (gap and index == 5)

        appearance = (
            2 if appearance_change and index >= 5
            else 1
        )

        rec = recognition(who, move)

        observed = observer.append_observation(
            sequence,
            {"screen": screen},
            rec,
            continuity_confirmed=continuity
        )

        hp = hp_record(
            sequence,
            bounds,
            quality=(
                "contiguous"
                if screen == "battle_command"
                else "low_or_unknown"
            ),
            continuity=continuity,
            appearance=appearance
        )

        visibility = tracker.append(
            hp,
            screen,
            message_candidate=rec[
                "message_candidate"
            ]
        )

        safety(observed)
        safety(observed["message_event"])
        safety(visibility)
        safety(visibility["gate"])

        if screen != "battle_command":

            check(
                visibility["current_hp_range"] is None,
                "Hidden HP accepted"
            )

        frames.append({
            "stream_id": "synthetic-integration",
            "target_side": "enemy",
            "screen": screen,
            "message_candidate": rec[
                "message_candidate"
            ],
            "hp_record": hp,
            "message_record": observed[
                "message_event"
            ]
        })

        tracked.append(visibility)

    return frames[1:], tracked, observer.snapshot()


print("\n=== SYNTHETIC CROSS-MODULE INTEGRATION ===")

frames, tracked, snapshot = build_interval()

result = analyze_hidden_hp_interval(
    frames,
    target_side="enemy",
    shared_sequence_confirmed=True
)

safety(result)

check(
    result["association_candidate"],
    "Integrated association missing"
)

check(
    result["diagnostic_delta_percentage_points"]
    == [-47, -43],
    "Integrated HP delta incorrect"
)

check(
    result["message_candidate_count"] == 1,
    "Duplicate message not suppressed"
)

check(
    result["hidden_frame_count"] == 4,
    "Hidden frame count incorrect"
)

check(
    tracked[-1]["observation_restored_candidate"],
    "HP restoration not detected"
)

check(
    tracked[-1]["previous_available_reference"][
        "diagnostic_percent_range"
    ] == [98, 100],
    "Previous HP reference lost"
)

check(
    snapshot["timeline"]["total_candidate_count"] == 1,
    "Unexpected message count"
)

check(
    snapshot["timeline"]["duplicate_count"] == 1,
    "Unexpected duplicate count"
)

print("Boundary to message timeline: PASS")
print("Message duplicate suppression: PASS")
print("HP visibility to restoration: PASS")
print("Hidden interval association: PASS")

print("\n=== NEGATIVE INTEGRATION SCENARIOS ===")

scenarios = [
    ("second_move", {"second_move": True}),
    ("sequence_gap", {"gap": True}),
    ("switch_screen", {"switch": True}),
    ("appearance_change", {"appearance_change": True}),
    ("same_side", {"actor": "enemy"}),
    ("no_decrease", {"final_bounds": [98, 100]}),
    ("hp_increase", {"final_bounds": [99, 100]})
]

for label, options in scenarios:

    bad_frames, _, _ = build_interval(**options)

    result = analyze_hidden_hp_interval(
        bad_frames,
        target_side="enemy",
        shared_sequence_confirmed=True
    )

    safety(result)

    check(
        not result["association_candidate"],
        "Unsafe association: " + label
    )

    print(label + ": HELD")

result = analyze_hidden_hp_interval(
    frames,
    target_side="enemy",
    shared_sequence_confirmed=False
)

safety(result)

check(
    not result["association_candidate"],
    "Unconfirmed sequence accepted"
)

bad = deepcopy(frames)
bad[2]["stream_id"] = "foreign-stream"

result = analyze_hidden_hp_interval(
    bad,
    target_side="enemy",
    shared_sequence_confirmed=True
)

safety(result)

check(
    not result["association_candidate"],
    "Foreign stream accepted"
)

print("Unconfirmed sequence: HELD")
print("Foreign stream: HELD")

print("\n=== CONTINUOUS HP WINDOW INTEGRATION ===")

observer = DiagnosticMessageObserver(
    "integration-battle"
)

hps = []
messages = []

for sequence, bounds in enumerate(
    ([98, 100], [78, 80], [53, 55]),
    1
):

    observed = observer.append_observation(
        sequence,
        {"screen": "unknown"},
        recognition("own", "earthquake"),
        continuity_confirmed=True
    )

    hps.append(hp_record(sequence, bounds))
    messages.append(observed["message_event"])

result = associate_message_hp_window(
    hps,
    messages,
    target_side="enemy",
    shared_sequence_confirmed=True
)

safety(result)

check(
    result["association_candidate"],
    "Continuous window association missing"
)

check(
    result["diagnostic_delta_percentage_points"]
    == [-47, -43],
    "Continuous window delta incorrect"
)

print("Continuous observation window: PASS")

print("\n=== INFERENCE ISOLATION ===")

bridge = build_hp_inference_diagnostic(
    hps[0],
    hps[1],
    [],
    [174, 184, 200, 207],
    event_coverage_confirmed=False
)

safety(bridge)

check(
    bridge["diagnostic_available"] is False,
    "Damage inference accepted without event coverage"
)

check(
    bridge["formal_evidence"] is None,
    "Unexpected formal evidence"
)

print("BI-007 inference bridge isolation: PASS")

print("\n=== REAL IMAGE INTEGRATION ===")

root = Path(os.environ["BI008_OUTPUT"])

audit = json.loads(
    (root / "integrated_observation_audit.json")
    .read_text(encoding="utf-8")
)

records = audit["records"]

check(
    len(records) == 460,
    "Unexpected audit size"
)

observer = DiagnosticMessageObserver(
    "unordered-image-audit",
    max_records=512
)

tracker = HPVisibilityTracker()

counts = Counter()
timings = []

for sequence, row in enumerate(records, 1):

    path = Path(row["path"])

    check(
        sha256(path.read_bytes()).hexdigest()
        == row["sha256"],
        "Source image changed"
    )

    with Image.open(path) as source:
        image = source.convert("RGB")

    original = image.tobytes()

    tick = perf_counter()

    state = read_battle_state(image)

    observed = observer.observe_image(
        sequence,
        image,
        continuity_confirmed=False
    )

    hp = observe_enemy_hp(image)

    # Placeholder identity is used only for isolation
    # testing. It is not a recognized Pokemon identity.

    record = {
        "battle_id": "unordered-image-audit",
        "subject_id": "unverified-image-subject",
        "species": "unverified",
        "appearance_id": sequence,
        "sequence": sequence,
        "continuity_confirmed": False,
        "observation": hp
    }

    visibility = tracker.append(
        record,
        state["screen"],
        message_candidate=row[
            "message_candidate"
        ]
    )

    timings.append(
        (perf_counter() - tick) * 1000
    )

    safety(observed)
    safety(observed["message_event"])
    safety(visibility)
    safety(visibility["gate"])

    check(
        not observed["message_event"][
            "new_message_candidate"
        ],
        "Unordered image created an event"
    )

    check(
        not observed["boundary"][
            "boundary_observed"
        ],
        "Unordered image created a boundary"
    )

    check(
        not visibility[
            "observation_restored_candidate"
        ],
        "Unordered image created a restoration"
    )

    check(
        not visibility["reference_is_stale"],
        "Reference crossed unordered images"
    )

    check(
        state["screen"] == row["screen"],
        "Screen regression"
    )

    if row["message_candidate"]:

        counts["message_images"] += 1

        check(
            visibility["current_hp_range"] is None,
            "Message image leaked HP"
        )

        counts["message_images_held"] += 1

    if visibility["gate"]["observation_available"]:
        counts["available"] += 1
    else:
        counts["unavailable"] += 1

    check(
        image.tobytes() == original,
        "Image input mutated"
    )

    check(
        sha256(path.read_bytes()).hexdigest()
        == row["sha256"],
        "Source image modified"
    )

    counts["images"] += 1

snapshot = observer.snapshot()

check(
    snapshot["timeline"]["total_candidate_count"] == 0,
    "Unordered event count nonzero"
)

check(
    snapshot["boundary"]["boundary_count"] == 0,
    "Unordered boundary count nonzero"
)

check(
    counts["message_images"] == 10,
    "Unexpected message image count"
)

check(
    counts["message_images_held"] == 10,
    "Message protection regression"
)

check(
    counts["images"] == 460,
    "Incomplete image regression"
)

check(
    counts["available"] + counts["unavailable"] == 460,
    "Observation count mismatch"
)

timings.sort()

p50 = timings[len(timings) // 2]

p95 = timings[
    min(
        len(timings) - 1,
        int(len(timings) * 0.95)
    )
]

print("Real image pipeline: 460/460 PASS")
print("Available HP observations:", counts["available"])
print("Unavailable HP observations:", counts["unavailable"])
print("Message image protection: 10/10 PASS")
print("Unordered message events: 0")
print("Unordered boundary events: 0")
print("Unordered HP restorations: 0")

print("\n=== DETERMINISM AND INPUT INTEGRITY ===")

original = deepcopy(frames)

first = analyze_hidden_hp_interval(
    frames,
    target_side="enemy",
    shared_sequence_confirmed=True
)

second = analyze_hidden_hp_interval(
    frames,
    target_side="enemy",
    shared_sequence_confirmed=True
)

check(
    first == second,
    "Non-deterministic association"
)

check(
    frames == original,
    "Frame inputs mutated"
)

check(
    json.loads(json.dumps(first)) == first,
    "JSON incompatibility"
)

print("\n=== FINAL VALIDATION ===")
print("Assertions:", assertions)
print("Cross-module integration: PASS")
print("Hidden HP interval integration: PASS")
print("Continuous HP window integration: PASS")
print("Boundary and duplicate integration: PASS")
print("HP visibility restoration integration: PASS")
print("Negative integration scenarios: 9/9 PASS")
print("BI-007 inference isolation: PASS")
print("Real image integration: 460/460 PASS")
print("Message image protection: 10/10 PASS")
print("Unordered event generation: 0")
print("Unordered boundary generation: 0")
print("Unordered HP restoration: 0")
print("Determinism: PASS")
print("Input integrity: PASS")
print("JSON compatibility: PASS")
print("Authorization isolation: PASS")
print("Pipeline p50 ms:", round(p50, 6))
print("Pipeline p95 ms:", round(p95, 6))
print("Elapsed seconds:", round(perf_counter() - start, 3))
print("Live capture continuity: UNVERIFIED")
print("Recognition calibration: UNVERIFIED")
print("Actual event coverage: UNCONFIRMED")
print("Actual damage cause: UNVERIFIED")
print("Formal evidence generation: DISABLED")
print("Probability updates: DISABLED")
print("EnemyBelief integration: NOT_CONNECTED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-008-7-B TEST: PASS")