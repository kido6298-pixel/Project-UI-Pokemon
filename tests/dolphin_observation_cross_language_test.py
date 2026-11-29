"""Python to Node.js diagnostic observation compatibility."""

from copy import deepcopy
from hashlib import sha256
from pathlib import Path
from PIL import Image
import json
import os
import subprocess
import time

from dolphin_adapter.observation_envelope import (
    create_observation_envelope,
    validate_observation_envelope,
    SAFETY_FLAGS,
)

from dolphin_adapter.observation_transaction import (
    TransactionalObservationProcessor,
)

START = time.perf_counter()
ASSERTIONS = 0


def check(condition):
    global ASSERTIONS
    assert condition
    ASSERTIONS += 1


def make(**changes):
    base = {
        "battle_id": "cross-language-battle",
        "stream_id": "cross-language-stream",
        "sequence": 10,
        "image_sha256": "a" * 64,
    }

    return create_observation_envelope(
        **{**base, **changes}
    )


def python_accepts(value):
    try:
        validate_observation_envelope(value)
        return True
    except ValueError:
        return False


identity = {
    "enemy_species": "Garchomp",
    "enemy_subject_id": "enemy-1",
    "enemy_appearance_id": 1,
}

visible = make(
    screen="battle_command",
    own_species="Bronzong",
    own_current_hp=100,
    own_max_hp=174,
    enemy_current_hp_range=[53, 55],
    **identity,
)

reference = {
    "battle_id": "cross-language-battle",
    "stream_id": "cross-language-stream",
    "species": "Garchomp",
    "subject_id": "enemy-1",
    "appearance_id": 1,
    "sequence": 9,
    "diagnostic_percent_range": [98, 100],
}

stale = make(
    continuity_confirmed=True,
    last_available_reference=reference,
    reference_is_stale=True,
    actor_candidate="own",
    move_candidate="earthquake",
    **identity,
)

cases = [
    make(),
    visible,
    stale,
    make(sequence=0),
    make(sequence=2**53 - 1),
    make(battle_id="日本語テスト"),
]

for flag in SAFETY_FLAGS:
    for invalid in (True, None, 0, 1, "false"):
        bad = deepcopy(visible)
        bad[flag] = invalid
        cases.append(bad)

for field in visible:
    bad = deepcopy(visible)
    del bad[field]
    cases.append(bad)

for invalid in (
    [-1, 10],
    [0, 101],
    [55, 53],
    [True, 100],
    ["0", 100],
    [],
    [50],
    [0, 50, 100],
):
    bad = deepcopy(visible)
    bad["enemy"]["current_hp_range"] = invalid
    cases.append(bad)

for invalid in (-1, True, 1.5, "1", 2**53):
    bad = deepcopy(visible)
    bad["capture"]["sequence"] = invalid
    cases.append(bad)

for field, invalid in (
    ("battle_id", "foreign"),
    ("stream_id", "foreign"),
    ("species", "Tyranitar"),
    ("subject_id", "enemy-2"),
    ("appearance_id", True),
    ("appearance_id", 2),
    ("sequence", 10),
    ("sequence", 11),
):
    bad = deepcopy(stale)

    bad["enemy"]["last_available_reference"][field] = invalid

    cases.append(bad)

for screen in (
    "unknown",
    "battle_switch",
    "battle_result",
):
    bad = deepcopy(visible)
    bad["screen"] = screen
    cases.append(bad)

bad = deepcopy(visible)
bad["formal_evidence"] = {"damage": 50}
cases.append(bad)

bad = deepcopy(visible)
bad["message"]["move_candidate"] = "earthquake"
cases.append(bad)

bad = deepcopy(stale)
bad["capture"]["continuity_confirmed"] = False
cases.append(bad)

synthetic_count = len(cases)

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

for index, row in enumerate(records):
    path = Path(row["path"])

    check(
        sha256(path.read_bytes()).hexdigest()
        == row["sha256"]
    )

    with Image.open(path) as opened:
        image = opened.convert("RGB")

    original = image.tobytes()

    result = processor.observe_image(
        image,
        sequence=index,
        continuity_confirmed=False,
    )

    observation = result["observation"]

    check(validate_observation_envelope(observation))
    check(observation["screen"] == row["screen"])

    check(
        observation["message"]["message_candidate"]
        == row["message_candidate"]
    )

    check(
        observation["capture"]["continuity_confirmed"]
        is False
    )

    check(
        observation["enemy"]["reference_is_stale"]
        is False
    )

    check(result["event"]["hidden_interval"] is None)
    check(result["event"]["hp_transition"] is None)

    for flag in SAFETY_FLAGS:
        check(observation[flag] is False)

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

    cases.append(observation)

check(messages == 10)
check(current_hp == 89)

node_script = r"""
const fs = require("node:fs");

const {
    parseObservationEnvelope,
} = require("./dolphin_adapter/observation_input.cjs");

const cases = JSON.parse(fs.readFileSync(0, "utf8"));

const results = cases.map(value => {
    try {
        const observation = parseObservationEnvelope(
            JSON.stringify(value)
        );

        return {
            accepted: true,
            observation,
        };
    } catch (error) {
        return {
            accepted: false,
            observation: null,
        };
    }
});

process.stdout.write(JSON.stringify(results));
"""

expected = [
    python_accepts(value)
    for value in cases
]

payload = json.dumps(
    cases,
    ensure_ascii=True,
    allow_nan=False,
).encode("utf-8")

start = time.perf_counter()

process = subprocess.run(
    ["node", "-e", node_script],
    input=payload,
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
    check=True,
    timeout=120,
)

node_elapsed = time.perf_counter() - start

results = json.loads(
    process.stdout.decode("utf-8")
)

check(len(results) == len(cases))

accepted = 0
rejected = 0

for index, (value, expected_valid, result) in enumerate(
    zip(cases, expected, results)
):
    if result["accepted"] is not expected_valid:
        raise AssertionError(
            f"Cross-language mismatch at case {index}"
        )

    check(result["accepted"] is expected_valid)

    if expected_valid:
        check(result["observation"] == value)
        accepted += 1
    else:
        check(result["observation"] is None)
        rejected += 1

check(accepted >= 460)
check(rejected > 0)

print("\n=== FINAL VALIDATION ===")
print("Assertions:", ASSERTIONS)
print("Python/Node.js compatibility: PASS")
print("Synthetic cases:", synthetic_count)
print("Real image observations: 460/460 PASS")
print("Total cross-language cases:", len(cases))
print("Accepted:", accepted)
print("Rejected:", rejected)
print("Validation disagreements: 0")
print("Enemy current HP candidates:", current_hp)
print("Message image protection: 10/10 PASS")
print("Current and stale HP isolation: PASS")
print("Authorization isolation: PASS")
print("Input integrity: PASS")
print("JSON round-trip preservation: PASS")
print("Node batch seconds:", round(node_elapsed, 4))
print("Elapsed seconds:", round(time.perf_counter() - START, 3))
print("Strategy AI connection: NOT_CONNECTED")
print("Formal inference: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-009-4-A TEST: PASS")
