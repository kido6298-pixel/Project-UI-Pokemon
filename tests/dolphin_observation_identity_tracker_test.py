from copy import deepcopy
from hashlib import sha256
from pathlib import Path
from unittest.mock import patch
from statistics import median
from PIL import Image
import json
import os
import time

from dolphin_adapter.observation_envelope import (
    create_observation_envelope,
    validate_observation_envelope,
    SAFETY_FLAGS,
)
from dolphin_adapter.observation_identity_tracker import (
    ObservationIdentityTracker,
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


class SyntheticPipeline:

    def observe_image(
        self,
        image,
        *,
        battle_id,
        stream_id,
        sequence,
        enemy_subject_id=None,
        enemy_appearance_id=None,
        expected_enemy_species=None,
    ):
        screen = image.get("screen", "battle_command")
        species = image.get("species", "Garchomp")
        actor = image.get("actor")
        move = image.get("move")

        valid_identity = (
            screen in ("battle_command", "battle_move")
            and species is not None
            and species == expected_enemy_species
            and actor is None
            and move is None
        )

        hp = (
            image.get("hp")
            if valid_identity
            else None
        )

        return create_observation_envelope(
            battle_id=battle_id,
            stream_id=stream_id,
            sequence=sequence,
            image_sha256=sha256(
                json.dumps(
                    image, sort_keys=True
                ).encode()
            ).hexdigest(),
            screen=screen,
            enemy_species=species,
            enemy_subject_id=(
                enemy_subject_id if valid_identity else None
            ),
            enemy_appearance_id=(
                enemy_appearance_id if valid_identity else None
            ),
            enemy_current_hp_range=hp,
            actor_candidate=actor,
            move_candidate=move,
        )


VISIBLE = {
    "screen": "battle_command",
    "species": "Garchomp",
    "hp": [98, 100],
}

HIDDEN = {
    "screen": "unknown",
    "species": None,
    "actor": "own",
    "move": "earthquake",
}

RESTORED = {
    **VISIBLE,
    "hp": [53, 55],
}


def tracker(**options):
    return ObservationIdentityTracker(
        "battle-1", "stream-1", **options
    )


def observe(t, sequence, frame, continuity=True):
    result = t.observe_image(
        frame,
        sequence=sequence,
        continuity_confirmed=continuity,
    )

    observation = result["session_record"]["observation"]

    check(validate_observation_envelope(observation))

    for flag in SAFETY_FLAGS:
        check(result[flag] is False)
        check(observation[flag] is False)
        check(result["session_record"][flag] is False)

    check(result["formal_evidence"] is None)

    return result


def enemy(result):
    return result["session_record"]["observation"]["enemy"]


with patch(
    "dolphin_adapter.observation_identity_tracker."
    "ObservationPipeline",
    SyntheticPipeline,
):
    t = tracker()

    first = observe(t, 1, VISIBLE)
    identity = first["identity_candidate"]

    check(identity["appearance_id"] == 1)
    check(enemy(first)["current_hp_range"] == [98, 100])

    for sequence in range(2, 20):
        hidden = observe(t, sequence, HIDDEN)

        check(hidden["identity_carried"] is True)
        check(hidden["identity_candidate"] == identity)
        check(hidden["species_recognized_this_frame"] is None)
        check(enemy(hidden)["current_hp_range"] is None)
        check(enemy(hidden)["reference_is_stale"] is True)

        check(
            enemy(hidden)["last_available_reference"]
            ["diagnostic_percent_range"] == [98, 100]
        )

    restored = observe(t, 20, RESTORED)

    check(restored["identity_candidate"] == identity)
    check(restored["identity_carried"] is False)
    check(enemy(restored)["current_hp_range"] == [53, 55])
    check(enemy(restored)["reference_is_stale"] is False)

    print("Hidden identity and HP reference: PASS")
    print("Restoration: PASS")

    cases = (
        (
            "switch_screen",
            {"screen": "battle_switch", "species": None},
            2, True,
        ),
        (
            "terminal_screen",
            {"screen": "battle_result", "species": None},
            2, True,
        ),
        (
            "unknown_without_message",
            {"screen": "unknown", "species": None},
            2, True,
        ),
        (
            "conflicting_species",
            {**HIDDEN, "species": "Tyranitar"},
            2, True,
        ),
        (
            "command_message_conflict",
            {**HIDDEN, "screen": "battle_command"},
            2, True,
        ),
        (
            "sequence_gap",
            HIDDEN, 3, True,
        ),
        (
            "continuity_lost",
            HIDDEN, 2, False,
        ),
        (
            "partial_message",
            {**HIDDEN, "actor": None},
            2, True,
        ),
    )

    for name, frame, sequence, continuity in cases:
        t = tracker()

        first = observe(t, 1, VISIBLE)

        result = observe(
            t, sequence, frame, continuity
        )

        check(result["identity_candidate"] is None)
        check(result["identity_carried"] is False)
        check(enemy(result)["last_available_reference"] is None)

        next_frame = observe(
            t, sequence + 1, RESTORED
        )

        check(
            next_frame["identity_candidate"]["appearance_id"]
            == 2
        )

        check(
            next_frame["identity_candidate"]
            != first["identity_candidate"]
        )

        print("Identity reset:", name, "PASS")

    t = tracker()

    first = observe(t, 1, VISIBLE)

    changed = observe(
        t, 2, {**VISIBLE, "species": "Tyranitar"}
    )

    check(changed["identity_candidate"]["appearance_id"] == 2)

    returned = observe(t, 3, VISIBLE)

    check(returned["identity_candidate"]["appearance_id"] == 3)

    check(
        returned["identity_candidate"]
        != first["identity_candidate"]
    )

    print("Species change and reappearance: PASS")

    t = tracker(max_hidden_frames=2)

    observe(t, 1, VISIBLE)

    for sequence in (2, 3):
        check(
            observe(t, sequence, HIDDEN)["identity_carried"]
            is True
        )

    expired = observe(t, 4, HIDDEN)

    check(expired["identity_candidate"] is None)
    check("hidden_frame_limit" in expired["reasons"])
    check(enemy(expired)["last_available_reference"] is None)

    print("Hidden identity expiration: PASS")

    t = tracker()

    observe(t, 1, VISIBLE)

    before = t.snapshot()

    for invalid in (1, 0, -1, True, 2.5, 2**53):
        reject(lambda: t.observe_image(
            VISIBLE, sequence=invalid
        ))
        check(t.snapshot() == before)

    reject(lambda: t.observe_image(
        VISIBLE,
        sequence=2,
        continuity_confirmed=1,
    ))

    check(t.snapshot() == before)

    original_pipeline = t._pipeline

    class ConflictingPipeline(SyntheticPipeline):
        def observe_image(self, image, **kwargs):
            result = super().observe_image(image, **kwargs)

            if kwargs.get("enemy_subject_id") is not None:
                result["capture"]["image_sha256"] = "b" * 64

            return result

    t._pipeline = ConflictingPipeline()

    reject(lambda: t.observe_image(
        VISIBLE,
        sequence=2,
        continuity_confirmed=True,
    ))

    check(t.snapshot() == before)

    t._pipeline = original_pipeline

    print("Recognition conflict isolation: PASS")
    print("Transaction isolation: PASS")

    t = tracker(max_records=8)
    other = tracker(max_records=8)

    benchmark_start = time.perf_counter()

    for sequence in range(1000):
        frame = (
            VISIBLE if sequence % 5 == 0 else HIDDEN
        )

        first = observe(t, sequence, frame)
        second = observe(other, sequence, frame)

        check(first == second)

    elapsed = time.perf_counter() - benchmark_start

    snapshot = t.snapshot()

    check(snapshot == other.snapshot())
    check(snapshot["session"]["retained_records"] == 8)
    check(snapshot["session"]["total_records"] == 1000)

    copy = t.snapshot()
    copy["session"]["records"].clear()

    check(t.snapshot() == snapshot)

    check(
        json.loads(json.dumps(snapshot, allow_nan=False))
        == snapshot
    )

    print("Bounded history: PASS")
    print("Determinism: PASS")
    print("Synthetic mean ms:",
          round(elapsed * 1000 / 2000, 6))


audit_path = Path(os.environ["BI009_AUDIT_PATH"])
audit = json.loads(audit_path.read_text(encoding="utf-8-sig"))

records = audit["records"]
check(len(records) == 460)

t = ObservationIdentityTracker(
    "saved-image-audit",
    "unordered-inventory",
)

messages = 0
current_hp = 0
carried = 0
linked = 0
stale = 0
episodes = set()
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

    result = observe(t, index, image, False)

    timings.append(
        (time.perf_counter() - start) * 1000
    )

    record = result["session_record"]
    observation = record["observation"]
    hp = observation["enemy"]

    check(observation["screen"] == row["screen"])

    check(
        observation["message"]["message_candidate"]
        == row["message_candidate"]
    )

    check(result["identity_carried"] is False)
    check(record["session_linked"] is False)
    check(hp["reference_is_stale"] is False)

    carried += int(result["identity_carried"])
    linked += int(record["session_linked"])
    stale += int(hp["reference_is_stale"])

    identity = result["identity_candidate"]

    if identity is not None:
        episode = identity["appearance_id"]
        check(episode not in episodes)
        episodes.add(episode)

    if hp["current_hp_range"] is not None:
        current_hp += 1
        check(identity is not None)

    if observation["message"]["message_candidate"]:
        messages += 1
        check(hp["current_hp_range"] is None)

    check(image.tobytes() == original)

    check(
        sha256(path.read_bytes()).hexdigest()
        == row["sha256"]
    )

    check(
        json.loads(json.dumps(result, allow_nan=False))
        == result
    )

check(messages == 10)
check(current_hp == 89)
check(carried == 0)
check(linked == 0)
check(stale == 0)

snapshot = t.snapshot()

check(snapshot["session"]["total_records"] == 460)
check(snapshot["session"]["retained_records"] == 120)

ordered = sorted(timings)
p95 = ordered[int((len(ordered) - 1) * 0.95)]

print("\n=== FINAL VALIDATION ===")
print("Assertions:", ASSERTIONS)
print("Diagnostic identity tracking: PASS")
print("Hidden identity and HP reference: PASS")
print("Current HP restoration: PASS")
print("Identity reset scenarios: 8/8 PASS")
print("Species change and reappearance: PASS")
print("Hidden identity expiration: PASS")
print("Recognition conflict isolation: PASS")
print("Transaction isolation: PASS")
print("Bounded history: PASS")
print("Real image regression: 460/460 PASS")
print("Enemy current HP candidates:", current_hp)
print("Message image protection: 10/10 PASS")
print("Unordered identity carries:", carried)
print("Unordered session links:", linked)
print("Unordered stale references:", stale)
print("Diagnostic episodes:", len(episodes))
print("Authorization isolation: PASS")
print("JSON compatibility: PASS")
print("Determinism: PASS")
print("Pipeline p50 ms:", round(median(timings), 4))
print("Pipeline p95 ms:", round(p95, 4))
print("Elapsed seconds:", round(time.perf_counter() - START, 3))
print("Actual identity verification: UNVERIFIED")
print("Live capture provenance: UNVERIFIED")
print("Temporal association: NOT_CONNECTED")
print("Formal inference: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-009-3-B TEST: PASS")
