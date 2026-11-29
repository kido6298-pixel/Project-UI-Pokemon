from hashlib import sha256
from pathlib import Path
from statistics import median
from PIL import Image
import json
import os
import time

from dolphin_adapter.battle_state import read_battle_state
from dolphin_adapter.hp_observation import observe_enemy_hp
from dolphin_adapter.hp_visibility_gate import gate_hp_observation
from dolphin_adapter.actor_message_recognition import (
    ActorMoveMessageRecognizer,
)
from dolphin_adapter.observation_envelope import (
    validate_observation_envelope,
    SAFETY_FLAGS,
)
from dolphin_adapter.observation_pipeline import (
    ObservationPipeline,
    image_fingerprint,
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


pipeline = ObservationPipeline()
recognizer = ActorMoveMessageRecognizer()

base = {
    "battle_id": "diagnostic-battle",
    "stream_id": "diagnostic-stream",
    "sequence": 0,
}

blank = Image.new("RGB", (1000, 800))
before = blank.tobytes()

result = pipeline.observe_image(blank, **base)

check(validate_observation_envelope(result))
check(result["screen"] == "unknown")
check(result["own"]["current_hp"] is None)
check(result["enemy"]["current_hp_range"] is None)
check(result["capture"]["continuity_confirmed"] is False)
check(result["capture"]["image_sha256"] == image_fingerprint(blank))
check(blank.tobytes() == before)
check(result == pipeline.observe_image(blank, **base))

check(
    image_fingerprint(blank)
    == image_fingerprint(blank.convert("RGBA"))
)

changed = blank.copy()
changed.putpixel((0, 0), (255, 255, 255))

check(image_fingerprint(blank) != image_fingerprint(changed))

reject(lambda: pipeline.observe_image(
    Image.new("RGB", (999, 800)), **base
))

reject(lambda: pipeline.observe_image(None, **base))

reject(lambda: pipeline.observe_image(
    blank, **{**base, "sequence": -1}
))

reject(lambda: pipeline.observe_image(
    blank, **{**base, "sequence": True}
))

reject(lambda: pipeline.observe_image(
    blank, **{**base, "battle_id": ""}
))

reject(lambda: pipeline.observe_image(
    blank, **{**base, "stream_id": ""}
))

reject(lambda: pipeline.observe_image(
    blank, **base, enemy_subject_id="enemy-1"
))

print("Synthetic input validation: PASS")
print("Canonical image fingerprint: PASS")

audit_path = Path(os.environ["BI009_AUDIT_PATH"])

if not audit_path.is_file():
    raise FileNotFoundError(audit_path)

audit = json.loads(audit_path.read_text(encoding="utf-8-sig"))
records = audit["records"]

check(len(records) == 460)

timings = []
message_count = 0
current_hp_count = 0
own_hp_count = 0
unsupported_count = 0
identity_tests = 0
screen_counts = {}

for index, row in enumerate(records):

    path = Path(row["path"])
    file_hash = sha256(path.read_bytes()).hexdigest()

    check(file_hash == row["sha256"])

    with Image.open(path) as opened:
        image = opened.convert("RGB")

    original = image.tobytes()

    state = read_battle_state(image)
    recognition = recognizer.recognize(image)
    hp = observe_enemy_hp(image)

    screen = state["screen"]

    enemy = state.get("enemy") or {}
    own = state.get("own") or {}

    species = enemy.get("species")

    message_present = (
        recognition["actor_candidate"] is not None
        or recognition["move_candidate"] is not None
    )

    gate = gate_hp_observation(
        screen,
        hp,
        message_candidate=message_present,
    )

    args = {
        "battle_id": "saved-image-audit",
        "stream_id": "unordered-inventory",
        "sequence": index,
    }

    identity = {}

    if species is not None:
        identity = {
            "enemy_subject_id": f"fixture-{index}",
            "enemy_appearance_id": 0,
            "expected_enemy_species": species,
        }

    start = time.perf_counter()

    result = pipeline.observe_image(
        image, **args, **identity
    )

    timings.append(
        (time.perf_counter() - start) * 1000
    )

    check(validate_observation_envelope(result))
    check(result["screen"] == screen)
    check(screen == row["screen"])

    check(
        result["capture"]["image_sha256"]
        == image_fingerprint(image)
    )

    check(
        result["capture"]["continuity_confirmed"]
        is False
    )

    check(result["message"]["actor_candidate"]
          == recognition["actor_candidate"])

    check(result["message"]["move_candidate"]
          == recognition["move_candidate"])

    check(result["message"]["message_candidate"]
          == recognition["message_candidate"])

    check(recognition["message_candidate"]
          == row["message_candidate"])

    check(result["enemy"]["species"] == species)
    check(result["own"]["species"] == own.get("species"))

    check(result["enemy"]["last_available_reference"] is None)
    check(result["enemy"]["reference_is_stale"] is False)
    check(result["formal_evidence"] is None)

    for flag in SAFETY_FLAGS:
        check(result[flag] is False)

    expected_range = None

    if (
        species is not None
        and gate["observation_available"] is True
    ):
        expected_range = gate["diagnostic_percent_range"]

    check(
        result["enemy"]["current_hp_range"]
        == expected_range
    )

    if message_present:
        check(result["enemy"]["current_hp_range"] is None)
        check(result["own"]["current_hp"] is None)

    if recognition["message_candidate"]:
        message_count += 1

    if screen not in ("battle_command", "battle_move"):
        unsupported_count += 1
        check(result["enemy"]["current_hp_range"] is None)
        check(result["own"]["current_hp"] is None)

    if result["enemy"]["current_hp_range"] is not None:
        current_hp_count += 1

        check(
            result["enemy"]["subject_id"]
            == identity["enemy_subject_id"]
        )

        if identity_tests < 10:
            no_identity = pipeline.observe_image(
                image, **args
            )

            check(
                no_identity["enemy"]["current_hp_range"]
                is None
            )

            mismatch = pipeline.observe_image(
                image,
                **args,
                **{
                    **identity,
                    "expected_enemy_species":
                        "different-species-fixture",
                },
            )

            check(
                mismatch["enemy"]["current_hp_range"]
                is None
            )

            check(mismatch["enemy"]["subject_id"] is None)

            identity_tests += 1

    if result["own"]["current_hp"] is not None:
        own_hp_count += 1
        check(result["own"]["current_hp"] == own["current_hp"])
        check(result["own"]["max_hp"] == own["max_hp"])
        check(own["hp_valid"] is True)

    encoded = json.dumps(
        result, allow_nan=False, sort_keys=True
    )

    check(json.loads(encoded) == result)

    if index % 25 == 0:
        check(
            result == pipeline.observe_image(
                image, **args, **identity
            )
        )

    check(image.tobytes() == original)
    check(sha256(path.read_bytes()).hexdigest() == file_hash)

    screen_counts[screen] = screen_counts.get(screen, 0) + 1

check(message_count == 10)
check(current_hp_count > 0)
check(own_hp_count > 0)
check(identity_tests == 10)

ordered = sorted(timings)
p95 = ordered[int((len(ordered) - 1) * 0.95)]

print("\n=== FINAL VALIDATION ===")
print("Assertions:", ASSERTIONS)
print("Real image integration: 460/460 PASS")
print("Fresh message recognition: 460/460 PASS")
print("Message image protection: 10/10 PASS")
print("Unsupported screen protection:", unsupported_count)
print("Enemy current HP candidates:", current_hp_count)
print("Own current HP candidates:", own_hp_count)
print("Missing/mismatched identity: 10/10 PASS")
print("Screen counts:", screen_counts)
print("Image fingerprint: PASS")
print("Input integrity: PASS")
print("JSON compatibility: PASS")
print("Determinism: PASS")
print("Authorization isolation: PASS")
print("Pipeline p50 ms:", round(median(timings), 4))
print("Pipeline p95 ms:", round(p95, 4))
print("Elapsed seconds:", round(time.perf_counter() - START, 3))
print("Temporal association: NOT_CONNECTED")
print("Live capture provenance: UNVERIFIED")
print("Actual identity continuity: UNVERIFIED")
print("Recognition calibration: UNVERIFIED")
print("Formal inference: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-009-2-B TEST: PASS")
