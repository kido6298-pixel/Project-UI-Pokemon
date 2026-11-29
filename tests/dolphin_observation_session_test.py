from copy import deepcopy
from hashlib import sha256
from pathlib import Path
from PIL import Image
import json
import os
import time

from dolphin_adapter.observation_envelope import (
    create_observation_envelope,
    validate_observation_envelope,
    SAFETY_FLAGS,
)
from dolphin_adapter.observation_pipeline import (
    ObservationPipeline,
)
from dolphin_adapter.observation_session import (
    ObservationSession,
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
    species="Garchomp",
    subject="enemy-1",
    appearance=1,
    **changes,
):
    values = {
        "battle_id": "battle-1",
        "stream_id": "stream-1",
        "sequence": sequence,
        "image_sha256": "a" * 64,
        "screen": screen,
        "enemy_species": species,
        "enemy_subject_id": subject,
        "enemy_appearance_id": appearance,
        "enemy_current_hp_range": hp,
    }

    return create_observation_envelope(
        **{**values, **changes}
    )


def session(**options):
    return ObservationSession(
        "battle-1", "stream-1", **options
    )


def append(s, envelope, continuity=True):
    original = deepcopy(envelope)

    result = s.append(
        envelope,
        continuity_confirmed=continuity,
    )

    check(envelope == original)
    check(validate_observation_envelope(
        result["observation"]
    ))

    for flag in SAFETY_FLAGS:
        check(result[flag] is False)
        check(result["observation"][flag] is False)

    check(result["formal_evidence"] is None)

    return result


s = session()

first = append(s, make(1, hp=[98, 100]))

check(first["session_linked"] is False)
check(first["reference_age"] == 0)

for sequence in range(2, 20):
    hidden = append(s, make(
        sequence,
        screen="unknown",
        actor_candidate="own",
        move_candidate="earthquake",
    ))

    enemy = hidden["observation"]["enemy"]

    check(hidden["session_linked"] is True)
    check(enemy["current_hp_range"] is None)
    check(enemy["reference_is_stale"] is True)
    check(
        enemy["last_available_reference"]
        ["diagnostic_percent_range"] == [98, 100]
    )
    check(hidden["reference_age"] == sequence - 1)

restored = append(s, make(20, hp=[53, 55]))
enemy = restored["observation"]["enemy"]

check(enemy["current_hp_range"] == [53, 55])
check(enemy["reference_is_stale"] is False)
check(enemy["last_available_reference"]["sequence"] == 20)
check(restored["reference_age"] == 0)

print("Continuous hidden HP reference: PASS")
print("Current HP restoration: PASS")

cases = (
    ("sequence_gap", make(3), True),
    ("continuity_lost", make(2), False),
    ("species_change", make(2, species="Tyranitar"), True),
    ("subject_change", make(2, subject="enemy-2"), True),
    ("appearance_change", make(2, appearance=2), True),
    ("switch_screen", make(2, screen="battle_switch"), True),
    ("terminal_screen", make(2, screen="battle_result"), True),
    ("identity_missing", make(
        2, species=None, subject=None, appearance=None
    ), True),
)

for name, frame, continuity in cases:
    s = session()

    append(s, make(1, hp=[98, 100]))

    result = append(s, frame, continuity)

    check(result["session_linked"] is False)
    check(result["identity_or_continuity_reset"] is True)

    enemy = result["observation"]["enemy"]

    check(enemy["last_available_reference"] is None)
    check(enemy["reference_is_stale"] is False)

    print("Reset:", name, "PASS")

s = session(max_reference_age=3)

append(s, make(1, hp=[98, 100]))

for sequence in (2, 3, 4):
    result = append(s, make(sequence))
    check(result["reference_age"] == sequence - 1)

expired = append(s, make(5))

check(expired["reference_age"] is None)
check(
    expired["observation"]["enemy"]
    ["last_available_reference"] is None
)
check("reference_expired" in expired["reasons"])

check(
    append(s, make(6))["observation"]["enemy"]
    ["last_available_reference"] is None
)

print("Reference expiration: PASS")

s = session()

append(s, make(1, hp=[98, 100]))

before = s.snapshot()

for invalid in (
    make(1),
    make(0),
    make(2, battle_id="foreign"),
    make(2, stream_id="foreign"),
    make(2, continuity_confirmed=True),
):
    reject(lambda: s.append(invalid))
    check(s.snapshot() == before)

reject(lambda: s.append(
    make(2), continuity_confirmed=1
))

check(s.snapshot() == before)

external = deepcopy(before["records"][0]["observation"])
external["capture"]["sequence"] = 2
external["enemy"]["current_hp_range"] = None
external["enemy"]["reference_is_stale"] = True
external["capture"]["continuity_confirmed"] = True

check(validate_observation_envelope(external))

reject(lambda: s.append(external))
check(s.snapshot() == before)

for invalid in (0, 1, True, 4097, 2.5):
    reject(lambda: session(max_records=invalid))

for invalid in (0, -1, True, 4097, 1.5):
    reject(lambda: session(max_reference_age=invalid))

print("Invalid input transaction isolation: PASS")

s = session(max_records=8)
other = session(max_records=8)

benchmark_start = time.perf_counter()

for sequence in range(1000):
    frame = make(
        sequence,
        hp=[50, 55] if sequence % 5 == 0 else None,
    )

    first = append(s, frame)
    second = append(other, frame)

    check(first == second)

benchmark_elapsed = time.perf_counter() - benchmark_start

snapshot = s.snapshot()

check(snapshot["retained_records"] == 8)
check(snapshot["total_records"] == 1000)
check(snapshot["last_sequence"] == 999)
check(snapshot == other.snapshot())

copy = s.snapshot()
copy["records"].clear()

check(s.snapshot() == snapshot)

encoded = json.dumps(
    snapshot, allow_nan=False, sort_keys=True
)

check(json.loads(encoded) == snapshot)

print("Bounded history: PASS")
print("Snapshot copy isolation: PASS")
print("Determinism: PASS")
print("Synthetic session mean ms:",
      round(benchmark_elapsed * 1000 / 2000, 6))

audit_path = Path(os.environ["BI009_AUDIT_PATH"])
audit = json.loads(audit_path.read_text(encoding="utf-8-sig"))

records = audit["records"]
check(len(records) == 460)

pipeline = ObservationPipeline()

real_session = ObservationSession(
    "saved-image-audit",
    "unordered-inventory",
    max_records=120,
)

messages = 0
current_hp = 0
linked_count = 0
stale_count = 0

for index, row in enumerate(records):
    path = Path(row["path"])

    check(
        sha256(path.read_bytes()).hexdigest()
        == row["sha256"]
    )

    with Image.open(path) as opened:
        image = opened.convert("RGB")

    original = image.tobytes()

    args = {
        "battle_id": "saved-image-audit",
        "stream_id": "unordered-inventory",
        "sequence": index,
    }

    initial = pipeline.observe_image(image, **args)

    species = initial["enemy"]["species"]

    if species is not None:
        frame = pipeline.observe_image(
            image,
            **args,
            enemy_subject_id=f"fixture-{index}",
            enemy_appearance_id=0,
            expected_enemy_species=species,
        )
    else:
        frame = initial

    result = append(real_session, frame, False)

    observation = result["observation"]
    enemy = observation["enemy"]

    check(observation["screen"] == row["screen"])
    check(
        observation["message"]["message_candidate"]
        == row["message_candidate"]
    )

    check(result["session_linked"] is False)
    check(enemy["reference_is_stale"] is False)

    linked_count += int(result["session_linked"])
    stale_count += int(enemy["reference_is_stale"])

    if enemy["current_hp_range"] is not None:
        current_hp += 1

        check(
            enemy["last_available_reference"]["sequence"]
            == index
        )
    else:
        check(enemy["last_available_reference"] is None)

    if observation["message"]["message_candidate"]:
        messages += 1
        check(enemy["current_hp_range"] is None)

    check(image.tobytes() == original)
    check(
        sha256(path.read_bytes()).hexdigest()
        == row["sha256"]
    )

check(messages == 10)
check(current_hp == 89)
check(linked_count == 0)
check(stale_count == 0)

snapshot = real_session.snapshot()

check(snapshot["total_records"] == 460)
check(snapshot["retained_records"] == 120)

check(
    json.loads(json.dumps(snapshot, allow_nan=False))
    == snapshot
)

print("\n=== FINAL VALIDATION ===")
print("Assertions:", ASSERTIONS)
print("Continuous hidden HP reference: PASS")
print("Current HP restoration: PASS")
print("Identity and continuity reset: 8/8 PASS")
print("Reference expiration: PASS")
print("Transaction isolation: PASS")
print("Bounded history: PASS")
print("Determinism: PASS")
print("JSON compatibility: PASS")
print("Real image regression: 460/460 PASS")
print("Enemy current HP candidates:", current_hp)
print("Message image protection: 10/10 PASS")
print("Unordered image links:", linked_count)
print("Unordered stale references:", stale_count)
print("Authorization isolation: PASS")
print("Elapsed seconds:", round(time.perf_counter() - START, 3))
print("Automatic identity tracking: NOT_CONNECTED")
print("Temporal association: NOT_CONNECTED")
print("Live capture provenance: UNVERIFIED")
print("Actual identity continuity: UNVERIFIED")
print("Formal inference: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-009-3-A TEST: PASS")
