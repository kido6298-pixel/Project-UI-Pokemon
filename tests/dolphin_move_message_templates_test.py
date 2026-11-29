from pathlib import Path
from hashlib import sha256
from copy import deepcopy
from tempfile import TemporaryDirectory
from PIL import Image
import numpy as np
import json
import os

from dolphin_adapter.move_message_recognition import (
    MoveMessageRecognizer,
    extract_normalized_move
)

from dolphin_adapter.move_message_templates import (
    DEFAULT_TEMPLATE_PATH,
    recognition_settings,
    encode_template,
    decode_template,
    load_move_templates,
    load_move_recognizer
)

assertions = 0


def check(condition, message):

    global assertions

    assert condition, message
    assertions += 1


document = json.loads(
    DEFAULT_TEMPLATE_PATH.read_text(
        encoding="utf-8"
    )
)

templates = load_move_templates()

check(
    set(templates) == {
        "earthquake", "crunch"
    },
    "Unexpected classes"
)

check(
    document["settings"]
    == recognition_settings(),
    "Settings mismatch"
)

print("\n=== TEMPLATE ROUND TRIP ===")

for record in document["templates"]:

    move, mask = decode_template(record)

    check(
        encode_template(
            move,
            mask,
            record["source_sha256"]
        ) == record,
        "Round trip mismatch"
    )

    check(
        np.array_equal(
            mask, templates[move][0]
        ),
        "Loaded mask mismatch"
    )

print("Template round trip: PASS")

print("\n=== CORRUPTION PROTECTION ===")


def reject(document, label):

    with TemporaryDirectory() as directory:

        path = Path(directory) / "test.json"

        path.write_text(
            json.dumps(document),
            encoding="utf-8"
        )

        try:
            load_move_templates(path)

        except ValueError:
            check(True, label)

        else:
            raise AssertionError(label)


bad = deepcopy(document)
bad["schema_version"] = 999
reject(bad, "Invalid schema")

bad = deepcopy(document)
bad["settings"]["white_threshold"] = 100
reject(bad, "Invalid settings")

bad = deepcopy(document)
bad["templates"][0]["mask_sha256"] = "0" * 64
reject(bad, "Invalid mask hash")

bad = deepcopy(document)
bad["templates"][0]["source_sha256"] = "invalid"
reject(bad, "Invalid source hash")

bad = deepcopy(document)
bad["templates"][0]["data"] = "!"
reject(bad, "Invalid encoded length")

bad = deepcopy(document)
data = bad["templates"][0]["data"]
bad["templates"][0]["data"] = "!" + data[1:]
reject(bad, "Invalid base64")

bad = deepcopy(document)
data = bad["templates"][0]["data"]
replacement = "A" if data[0] != "A" else "B"
bad["templates"][0]["data"] = replacement + data[1:]
reject(bad, "Corrupted mask data")

bad = deepcopy(document)
bad["templates"][0]["white_pixels"] += 1
reject(bad, "Invalid pixel count")

bad = deepcopy(document)
bad["templates"].append(
    deepcopy(bad["templates"][0])
)
reject(bad, "Duplicate template")

bad = deepcopy(document)
conflicting = deepcopy(bad["templates"][0])
conflicting["move"] = "anothermove"
bad["templates"].append(conflicting)
reject(bad, "Conflicting classes")

bad = deepcopy(document)
bad["templates"] = []
reject(bad, "Missing templates")

for field in (
    "recognition_calibrated",
    "independent_accuracy_verified",
    "formal_event_authorized",
    "usable_for_inference",
    "execution_authorized",
    "ready_for_execution"
):

    bad = deepcopy(document)
    bad[field] = True
    reject(bad, "Unsafe flag: " + field)

bad = deepcopy(document)
bad["diagnostic_only"] = False
reject(bad, "Diagnostic isolation disabled")

print("Corruption and authorization guards: PASS")

print("\n=== PERSISTENT RECOGNIZER TEST ===")

persistent = load_move_recognizer()

blank = persistent.recognize(
    Image.new("RGB", (1000, 800))
)

check(
    blank["move_candidate"] is None,
    "Blank image accepted"
)

check(
    blank["usable_for_inference"] is False,
    "Inference unexpectedly enabled"
)

check(
    blank["execution_authorized"] is False,
    "Execution unexpectedly enabled"
)

check(
    blank["ready_for_execution"] is False,
    "Execution readiness unexpectedly enabled"
)

review = document["visual_review"]

check(len(review) == 7, "Review count")

template_hashes = {
    row["source_sha256"]
    for row in document["templates"]
}

for row in review:

    check(
        row["source_sha256"] not in template_hashes,
        "Validation image used as template"
    )

    check(
        row["used_as_template"] is False,
        "Invalid review metadata"
    )

print("Validation image separation: PASS")

print("\n=== SAVED IMAGE EQUIVALENCE ===")

audit = Path(
    os.environ.get("BI008_OUTPUT", "")
) / "image_inventory.json"

if not audit.is_file():

    raise RuntimeError(
        "Saved image inventory required for this audit"
    )

inventory = json.loads(
    audit.read_text(encoding="utf-8")
)

records = inventory["message_candidates"]


def load_record(record):

    path = Path(record["path"])

    check(
        sha256(path.read_bytes()).hexdigest()
        == record["sha256"],
        "Source image changed"
    )

    with Image.open(path) as source:
        return source.convert("RGB")


original = MoveMessageRecognizer({
    "earthquake": [
        extract_normalized_move(
            load_record(records[17])
        )["mask"]
    ],
    "crunch": [
        extract_normalized_move(
            load_record(records[21])
        )["mask"]
    ]
})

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
    24: None,
    35: "earthquake",
    47: "earthquake",
    48: "earthquake",
    59: "crunch",
    60: "crunch",
    103: "crunch",
    104: "crunch"
}

for number, move in expected.items():

    image = load_record(records[number - 1])

    result = persistent.recognize(image)

    check(
        result == original.recognize(image),
        "Persistent recognition mismatch"
    )

    check(
        result["move_candidate"] == move,
        "Unexpected move label"
    )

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
        json.loads(json.dumps(result)) == result,
        "JSON incompatibility"
    )

print("\n=== FINAL VALIDATION ===")
print("Assertions:", assertions)
print("Persistent templates: IMPLEMENTED")
print("Template classes: 2")
print("Template round trip: PASS")
print("Template integrity validation: PASS")
print("Corruption protection: PASS")
print("Authorization isolation: PASS")
print("Original recognition equivalence: 21/21 PASS")
print("Original labeled fixtures: 14/14 PASS")
print("Additional visual review fixtures: 7/7 PASS")
print("Validation images excluded from templates: PASS")
print("Runtime template loading: PASS")
print("Independent accuracy: UNVERIFIED")
print("Recognition calibration: UNVERIFIED")
print("Actor identification: NOT_CONNECTED")
print("Formal event generation: DISABLED")
print("EnemyBelief integration: NOT_CONNECTED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-008-3-C TEST: PASS")