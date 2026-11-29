from pathlib import Path
from hashlib import sha256
from tempfile import TemporaryDirectory
from copy import deepcopy
from PIL import Image
from time import perf_counter
import numpy as np
import json
import os

from dolphin_adapter.actor_message_recognition import (
    ActorMoveMessageRecognizer,
    DEFAULT_ACTOR_TEMPLATE_PATH,
    SAFETY_FLAGS,
    actor_settings,
    load_actor_templates,
    encode_actor_template,
    decode_actor_template,
    classify_actor_mask
)

assertions = 0
start = perf_counter()


def check(condition, message):

    global assertions

    assert condition, message
    assertions += 1


document = json.loads(
    DEFAULT_ACTOR_TEMPLATE_PATH.read_text(
        encoding="utf-8"
    )
)

templates = load_actor_templates()

print("\n=== TEMPLATE INTEGRITY ===")

for record in document["templates"]:

    actor, mask = decode_actor_template(record)

    check(
        np.array_equal(
            templates[actor],
            mask
        ),
        "Template mismatch"
    )

    check(
        encode_actor_template(
            actor,
            mask,
            record["source_sha256"]
        ) == record,
        "Round trip mismatch"
    )


def reject(bad, label):

    with TemporaryDirectory() as directory:

        path = Path(directory) / "actor.json"

        path.write_text(
            json.dumps(bad),
            encoding="utf-8"
        )

        try:
            load_actor_templates(path)

        except ValueError:
            check(True, label)

        else:
            raise AssertionError(label)


bad = deepcopy(document)
bad["templates"][0]["mask_sha256"] = "0" * 64
reject(bad, "Corrupted mask hash")

bad = deepcopy(document)
bad["templates"][0]["data"] = "!"
reject(bad, "Corrupted data")

bad = deepcopy(document)
bad["settings"]["threshold"] = 100
reject(bad, "Changed settings")

bad = deepcopy(document)
bad["templates"][1] = deepcopy(
    bad["templates"][0]
)
reject(bad, "Duplicate actor")

bad = deepcopy(document)
bad["schema_version"] = 999
reject(bad, "Unsupported schema")

for field in SAFETY_FLAGS:

    bad = deepcopy(document)
    bad[field] = True
    reject(bad, "Unsafe flag: " + field)

print("Template integrity and safety: PASS")

print("\n=== ACTOR CLASSIFICATION GUARDS ===")

for actor in ("own", "enemy"):

    result = classify_actor_mask(
        templates[actor],
        templates
    )

    check(
        result["actor_candidate"] == actor,
        "Template self match"
    )

result = classify_actor_mask(
    None,
    templates
)

check(
    result["actor_candidate"] is None,
    "Missing prefix accepted"
)

# Test the ambiguity guard independently of extraction.

result = classify_actor_mask(
    templates["enemy"],
    {
        "enemy": templates["enemy"],
        "own": templates["enemy"]
    }
)

check(
    result["actor_candidate"] is None,
    "Ambiguous actor accepted"
)

recognizer = ActorMoveMessageRecognizer()

blank = recognizer.recognize(
    Image.new("RGB", (1000, 800))
)

check(
    blank["actor_candidate"] is None,
    "Blank actor accepted"
)

check(
    blank["actor_reason"] == "move_recognition_held",
    "Move gate bypassed"
)

try:
    recognizer.recognize(
        Image.new("RGB", (999, 800))
    )

except ValueError:
    check(True, "Invalid size rejected")

else:
    raise AssertionError("Invalid size accepted")

print("Actor ambiguity and move gate: PASS")

print("\n=== COMPLETE INVENTORY REGRESSION ===")

root = Path(os.environ["BI008_OUTPUT"])

inventory = json.loads(
    (root / "image_inventory.json").read_text(
        encoding="utf-8"
    )
)

benchmark = json.loads(
    (
        root
        / "actor_combined_test"
        / "combined_actor_benchmark.json"
    ).read_text(encoding="utf-8")
)

expected_scan = {
    row["number"]: row
    for row in benchmark["scan"]
}

expected_labels = {
    7: None,
    8: None,
    13: None,
    14: None,
    15: None,
    16: None,
    17: None,
    18: "enemy",
    19: None,
    20: None,
    21: None,
    22: "enemy",
    23: "enemy",
    24: None,
    35: "own",
    47: "own",
    48: "own",
    59: "enemy",
    60: "enemy",
    103: "enemy",
    104: "enemy"
}

counts = {
    "enemy": 0,
    "own": 0,
    "actor_held": 0,
    "move_held": 0
}

labeled_correct = 0

for number, record in enumerate(
    inventory["message_candidates"],
    1
):

    path = Path(record["path"])

    check(
        sha256(
            path.read_bytes()
        ).hexdigest() == record["sha256"],
        "Source image changed"
    )

    with Image.open(path) as source:
        image = source.convert("RGB")

    original = image.tobytes()

    result = recognizer.recognize(image)

    check(
        image.tobytes() == original,
        "Input image changed"
    )

    check(
        result == recognizer.recognize(image),
        "Non-deterministic recognition"
    )

    check(
        json.loads(json.dumps(result)) == result,
        "JSON incompatibility"
    )

    for field in SAFETY_FLAGS:

        check(
            result[field] is False,
            "Unsafe flag: " + field
        )

    if number in expected_labels:

        check(
            result["actor_candidate"]
            == expected_labels[number],
            "Incorrect labeled actor"
        )

        labeled_correct += 1

    if number not in expected_scan:

        check(
            result["move_candidate"] is None,
            "Unexpected move candidate"
        )

        check(
            result["actor_candidate"] is None,
            "Actor without move"
        )

        counts["move_held"] += 1
        continue

    previous = expected_scan[number]

    for field in (
        "move_candidate",
        "actor_candidate"
    ):

        check(
            result[field] == previous[field],
            "Benchmark mismatch: " + field
        )

    for field in (
        "enemy_score",
        "own_score"
    ):

        if previous[field] is None:

            check(
                result[field] is None,
                "Unexpected score"
            )

        else:

            check(
                abs(
                    result[field] - previous[field]
                ) < 1e-12,
                "Score mismatch"
            )

    actor = result["actor_candidate"]

    counts[
        actor if actor is not None
        else "actor_held"
    ] += 1

check(
    counts == benchmark["counts"],
    "Inventory count mismatch"
)

check(
    labeled_correct == 21,
    "Missing labeled fixtures"
)

print("\n=== TEMPLATE COPY ISOLATION ===")

external = load_actor_templates()

isolated = ActorMoveMessageRecognizer(external)

record = inventory["message_candidates"][17]

with Image.open(record["path"]) as source:
    image = source.convert("RGB")

before = isolated.recognize(image)

for mask in external.values():
    mask[:] = False

check(
    isolated.recognize(image) == before,
    "External template mutation affected recognizer"
)

print("\n=== FINAL VALIDATION ===")
print("Assertions:", assertions)
print("Actor recognition module: IMPLEMENTED")
print("Persistent actor templates: 2/2")
print("Template integrity: PASS")
print("Template copy isolation: PASS")
print("Move recognition gate: PASS")
print("Actor ambiguity protection: PASS")
print("Labeled fixtures: 21/21 PASS")
print("Partial and negative protection: 11/11 PASS")
print("Inventory regression:", sum(counts.values()))
print("Enemy candidates:", counts["enemy"])
print("Own candidates:", counts["own"])
print("Actor held:", counts["actor_held"])
print("Move held:", counts["move_held"])
print("Previous benchmark equivalence: PASS")
print("Deterministic recognition: PASS")
print("JSON compatibility: PASS")
print("Input integrity: PASS")
print("Elapsed seconds:", round(perf_counter() - start, 3))
print("Full prefix verification: UNVERIFIED")
print("Arbitrary nickname support: UNVERIFIED")
print("Independent accuracy: UNVERIFIED")
print("Actor identity verification: DISABLED")
print("Formal event generation: DISABLED")
print("EnemyBelief integration: NOT_CONNECTED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-008-3-D-3 TEST: PASS")