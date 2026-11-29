from pathlib import Path
from hashlib import sha256
from time import perf_counter
from statistics import median
from PIL import Image
import numpy as np
import json
import os

from dolphin_adapter.move_message_recognition import (
    extract_normalized_move,
    normalize_move_mask,
    compare_move_masks,
    MoveMessageRecognizer
)

root = Path(os.environ["BI008_OUTPUT"])

inventory = json.loads(
    (root / "image_inventory.json").read_text(
        encoding="utf-8"
    )
)

records = inventory["message_candidates"]

assert len(records) >= 24

assertions = 0


def check(condition, message):

    global assertions

    assert condition, message
    assertions += 1


def load_record(record):

    path = Path(record["path"])

    check(
        sha256(path.read_bytes()).hexdigest()
        == record["sha256"],
        "Source image changed"
    )

    with Image.open(path) as source:
        image = source.convert("RGB")

    check(
        image.size == (1000, 800),
        "Invalid image size"
    )

    return image


def load(number):

    return load_record(
        records[number - 1]
    )


def check_safety(result):

    for field in (
        "actor_verified",
        "move_execution_verified",
        "damage_verified",
        "recognition_calibrated",
        "event_coverage_confirmed",
        "formal_event_authorized",
        "usable_for_inference",
        "execution_authorized",
        "ready_for_execution"
    ):

        check(
            result[field] is False,
            field
        )

    check(
        result["diagnostic_only"] is True,
        "Diagnostic isolation"
    )


print("\n=== TEMPLATE CONSTRUCTION ===")

earthquake = extract_normalized_move(load(18))
crunch = extract_normalized_move(load(22))

check(
    earthquake is not None,
    "Missing Earthquake template"
)

check(
    crunch is not None,
    "Missing Crunch template"
)

recognizer = MoveMessageRecognizer({
    "earthquake": [earthquake["mask"]],
    "crunch": [crunch["mask"]]
})

print("Template classes: 2")
print("Template images: 2")

print("\n=== LABELED FIXTURE TESTS ===")

expected = {
    7: None,
    8: None,
    13: None,
    14: None,
    15: None,
    16: None,
    17: None,
    18: "earthquake",
    19: None,
    20: None,
    21: None,
    22: "crunch",
    23: "crunch",
    24: None
}

for number, move in expected.items():

    image = load(number)

    original = image.tobytes()

    result = recognizer.recognize(image)

    check(
        result["move_candidate"] == move,
        (number, move, result)
    )

    check(
        result == recognizer.recognize(image),
        "Non-deterministic recognition"
    )

    check(
        image.tobytes() == original,
        "Input image modified"
    )

    check(
        json.loads(json.dumps(result)) == result,
        "JSON incompatibility"
    )

    check_safety(result)

    print(
        number,
        result["classification"],
        result["move_candidate"],
        result["score"]
    )

print("\n=== TRANSLATION REGRESSION ===")

reference = np.zeros(
    (85, 1000),
    dtype=bool
)

reference[20:60, 100:110] = True
reference[20:30, 100:160] = True
reference[50:60, 100:160] = True
reference[20:60, 180:190] = True
reference[35:45, 180:240] = True
reference[20:60, 260:270] = True

original = normalize_move_mask(reference)

check(original is not None, "Missing reference")

for shift in (0, 50, 100, 150, 200, 300):

    translated = np.zeros_like(reference)

    translated[:, shift:] = (
        reference[:, :1000 - shift]
    )

    normalized = normalize_move_mask(translated)

    check(
        normalized is not None,
        "Translation extraction failed"
    )

    check(
        compare_move_masks(
            original["mask"],
            normalized["mask"]
        ) == 1.0,
        "Translation invariance failed"
    )

print("Translation cases: 6/6 PASS")

print("\n=== AMBIGUITY PROTECTION ===")

ambiguous = MoveMessageRecognizer({
    "first": [crunch["mask"]],
    "second": [crunch["mask"]]
})

result = ambiguous.recognize(load(22))

check(
    result["move_candidate"] is None,
    "Ambiguous match accepted"
)

check(
    "insufficient_class_separation"
    in result["reasons"],
    "Missing ambiguity reason"
)

check_safety(result)

print("Identical competing templates: HELD")

print("\n=== INVALID INPUT TESTS ===")

try:

    recognizer.recognize(
        Image.new("RGB", (100, 100))
    )

except ValueError:
    check(True, "Invalid size rejected")

else:
    raise AssertionError("Invalid size accepted")

try:

    MoveMessageRecognizer({
        "crunch": [crunch["mask"]]
    })

except ValueError:
    check(True, "Single class rejected")

else:
    raise AssertionError("Single class accepted")

print("Invalid input rejection: PASS")

print("\n=== TEMPLATE OWNERSHIP ===")

image = load(22)
before = recognizer.recognize(image)

crunch["mask"][:] = False

check(
    recognizer.recognize(image) == before,
    "External template mutation affected recognizer"
)

print("Template copy isolation: PASS")

print("\n=== UNUSED IMAGE SCAN ===")

excluded = set(expected)
scan_results = []
timings = []

for number, record in enumerate(records, 1):

    if number in excluded:
        continue

    image = load_record(record)

    start = perf_counter()

    result = recognizer.recognize(image)

    timings.append(
        (perf_counter() - start) * 1000
    )

    check_safety(result)

    if result["move_candidate"] is not None:

        scan_results.append({
            "number": number,
            "path": record["path"],
            "sha256": record["sha256"],
            "move_candidate": result["move_candidate"],
            "score": result["score"],
            "margin": result["margin"]
        })

output = root / "move_recognition_scan"
output.mkdir(exist_ok=True)

summary = {
    "schema_version": 1,
    "scanned_images": len(timings),
    "candidate_count": len(scan_results),
    "candidates": scan_results,
    "independent_accuracy_verified": False,
    "recognition_calibrated": False,
    "event_coverage_confirmed": False,
    "usable_for_inference": False,
    "execution_authorized": False,
    "ready_for_execution": False
}

(output / "scan_results.json").write_text(
    json.dumps(summary, indent=2),
    encoding="utf-8"
)

print("Unused images:", len(timings))
print("Unverified matches:", len(scan_results))

for row in scan_results[:30]:
    print(json.dumps(row))

if timings:

    ordered = sorted(timings)

    print(
        "Recognition p50 ms:",
        round(median(ordered), 4)
    )

    print(
        "Recognition p95 ms:",
        round(
            ordered[
                int(0.95 * (len(ordered) - 1))
            ],
            4
        )
    )

print("\n=== FINAL VALIDATION ===")
print("Assertions:", assertions)
print("Move recognition module: IMPLEMENTED")
print("Template classes: 2")
print("Labeled fixtures: 14/14 PASS")
print("Translation tests: 6/6 PASS")
print("Ambiguity protection: PASS")
print("Invalid input rejection: PASS")
print("Template copy isolation: PASS")
print("Input integrity: PASS")
print("Deterministic recognition: PASS")
print("JSON compatibility: PASS")
print("Unused images scanned:", len(timings))
print("Unverified matches:", len(scan_results))
print("Independent accuracy: UNVERIFIED")
print("Recognition calibration: UNVERIFIED")
print("Actor identification: NOT_CONNECTED")
print("Persistent templates: NOT_IMPLEMENTED")
print("Formal event generation: DISABLED")
print("EnemyBelief integration: NOT_CONNECTED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-008-3-A TEST: PASS")