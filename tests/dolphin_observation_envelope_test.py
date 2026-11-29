from copy import deepcopy
import json
import time

from dolphin_adapter.observation_envelope import (
    create_observation_envelope,
    validate_observation_envelope,
    SAFETY_FLAGS,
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


BASE = {
    "battle_id": "battle-1",
    "stream_id": "stream-1",
    "sequence": 10,
    "image_sha256": "a" * 64,
}


def make(**changes):
    return create_observation_envelope(**{**BASE, **changes})


empty = make()

check(validate_observation_envelope(empty))
check(empty["own"]["current_hp"] is None)
check(empty["enemy"]["current_hp_range"] is None)
check(empty["formal_evidence"] is None)
check(empty["diagnostic_only"] is True)

for flag in SAFETY_FLAGS:
    check(empty[flag] is False)

    for invalid in (True, None, 0, 1, "false"):
        bad = deepcopy(empty)
        bad[flag] = invalid
        reject(lambda: validate_observation_envelope(bad))

print("Authorization isolation: PASS")

IDENTITY = {
    "enemy_species": "Garchomp",
    "enemy_subject_id": "enemy-1",
    "enemy_appearance_id": 1,
}

for screen in ("battle_command", "battle_move"):
    for hp in ([0, 0], [0, 15], [53, 55], [100, 100]):
        envelope = make(
            screen=screen,
            own_species="Bronzong",
            own_current_hp=100,
            own_max_hp=174,
            enemy_current_hp_range=hp,
            **IDENTITY,
        )
        check(validate_observation_envelope(envelope))
        check(envelope["enemy"]["current_hp_range"] == hp)

for screen in ("unknown", "battle_switch", "battle_result"):
    reject(lambda: make(
        screen=screen,
        enemy_current_hp_range=[50, 55],
        **IDENTITY,
    ))

    reject(lambda: make(
        screen=screen,
        own_species="Bronzong",
        own_current_hp=100,
        own_max_hp=174,
    ))

for actor in ("own", "enemy"):
    for move in ("earthquake", "crunch"):
        message = make(actor_candidate=actor, move_candidate=move)
        check(message["message"]["message_candidate"] is True)

        reject(lambda: make(
            screen="battle_command",
            actor_candidate=actor,
            move_candidate=move,
            enemy_current_hp_range=[50, 55],
            **IDENTITY,
        ))

reject(lambda: make(
    screen="battle_command",
    move_candidate="earthquake",
    enemy_current_hp_range=[50, 55],
    **IDENTITY,
))

print("Screen and message HP protection: PASS")

REFERENCE = {
    "battle_id": "battle-1",
    "stream_id": "stream-1",
    "species": "Garchomp",
    "subject_id": "enemy-1",
    "appearance_id": 1,
    "sequence": 9,
    "diagnostic_percent_range": [98, 100],
}

stale = make(
    continuity_confirmed=True,
    last_available_reference=REFERENCE,
    reference_is_stale=True,
    **IDENTITY,
)

check(stale["enemy"]["current_hp_range"] is None)
check(stale["enemy"]["reference_is_stale"] is True)
check(stale["enemy"]["last_available_reference"] == REFERENCE)

for field, invalid in (
    ("battle_id", "foreign"),
    ("stream_id", "foreign"),
    ("species", "Tyranitar"),
    ("subject_id", "enemy-2"),
    ("appearance_id", 2),
    ("appearance_id", True),
    ("sequence", 10),
    ("sequence", 11),
    ("sequence", -1),
):
    reference = deepcopy(REFERENCE)
    reference[field] = invalid

    reject(lambda: make(
        continuity_confirmed=True,
        last_available_reference=reference,
        reference_is_stale=True,
        **IDENTITY,
    ))

reject(lambda: make(
    last_available_reference=REFERENCE,
    reference_is_stale=True,
    **IDENTITY,
))

reject(lambda: make(reference_is_stale=True))

current_reference = {
    **REFERENCE,
    "sequence": 10,
}

current = make(
    screen="battle_command",
    enemy_current_hp_range=[98, 100],
    last_available_reference=current_reference,
    **IDENTITY,
)

check(validate_observation_envelope(current))

reject(lambda: make(
    screen="battle_command",
    enemy_current_hp_range=[50, 55],
    last_available_reference=current_reference,
    **IDENTITY,
))

print("Current and stale HP separation: PASS")
print("Reference identity isolation: PASS")

for invalid in (
    [-1, 10], [20, 10], [0, 101],
    [True, 100], [0, float("nan")],
    [0, float("inf")], ["0", 100],
    [], [50], [0, 50, 100], (0, 100),
):
    reject(lambda: make(
        screen="battle_command",
        enemy_current_hp_range=invalid,
        **IDENTITY,
    ))

for invalid in (-1, True, 1.5, "1", 2**53):
    reject(lambda: make(sequence=invalid))

for invalid in ("", "abc", "G" * 64, None):
    reject(lambda: make(image_sha256=invalid))

for invalid in ("", " ", None, 123):
    reject(lambda: make(battle_id=invalid))
    reject(lambda: make(stream_id=invalid))

for current_hp, max_hp in (
    (-1, 174), (175, 174), (True, 174),
    (1, 0), (1, 715), (100, None),
    (None, 174),
):
    reject(lambda: make(
        screen="battle_command",
        own_species="Bronzong",
        own_current_hp=current_hp,
        own_max_hp=max_hp,
    ))

reject(lambda: make(actor_candidate="own"))
reject(lambda: make(actor_candidate="foreign", move_candidate="crunch"))
reject(lambda: make(move_candidate=""))
reject(lambda: make(continuity_confirmed=1))

for field in empty:
    bad = deepcopy(empty)
    del bad[field]
    reject(lambda: validate_observation_envelope(bad))

bad = deepcopy(empty)
bad["unexpected"] = True
reject(lambda: validate_observation_envelope(bad))

bad = deepcopy(empty)
bad["formal_evidence"] = {"damage": 50}
reject(lambda: validate_observation_envelope(bad))

bad = deepcopy(empty)
bad["diagnostics"]["hp_change"] = {"damage": 50}
reject(lambda: validate_observation_envelope(bad))

print("Invalid input rejection: PASS")

source_range = [50, 55]

result = make(
    screen="battle_command",
    enemy_current_hp_range=source_range,
    **IDENTITY,
)

source_range[0] = 0
check(result["enemy"]["current_hp_range"] == [50, 55])

reference = deepcopy(REFERENCE)

result = make(
    continuity_confirmed=True,
    last_available_reference=reference,
    reference_is_stale=True,
    **IDENTITY,
)

reference["diagnostic_percent_range"][0] = 0

check(
    result["enemy"]["last_available_reference"]
    ["diagnostic_percent_range"] == [98, 100]
)

print("Input copy isolation: PASS")

for envelope in (empty, stale, current, result):
    encoded = json.dumps(envelope, allow_nan=False, sort_keys=True)
    decoded = json.loads(encoded)
    check(decoded == envelope)
    check(validate_observation_envelope(decoded))

print("JSON compatibility: PASS")

benchmark_start = time.perf_counter()

for sequence in range(10000):
    first = make(sequence=sequence)
    second = make(sequence=sequence)
    check(first == second)

elapsed = time.perf_counter() - benchmark_start

print("Determinism: PASS")
print("Benchmark envelopes: 20000")
print("Mean envelope ms:", round(elapsed * 1000 / 20000, 6))

print("\n=== FINAL VALIDATION ===")
print("Assertions:", ASSERTIONS)
print("Schema validation: PASS")
print("Unknown HP preservation: PASS")
print("Current and stale HP isolation: PASS")
print("Reference identity isolation: PASS")
print("Screen and message protection: PASS")
print("Authorization isolation: PASS")
print("JSON compatibility: PASS")
print("Determinism: PASS")
print("Elapsed seconds:", round(time.perf_counter() - START, 3))
print("Live capture provenance: UNVERIFIED")
print("Actual identity continuity: UNVERIFIED")
print("Recognition calibration: UNVERIFIED")
print("Formal inference: DISABLED")
print("execution_authorized: false")
print("ready_for_execution: false")
print("BI-009-2-A TEST: PASS")
