"""Read-only diagnostic observation envelope.

No formal evidence, probability update or execution authority
may be derived from this envelope.
"""

from copy import deepcopy
import math
import re


SCHEMA_VERSION = 1
MAX_SAFE_INTEGER = 9007199254740991

SUPPORTED_HP_SCREENS = frozenset((
    "battle_command",
    "battle_move",
))

SAFETY_FLAGS = (
    "capture_provenance_verified",
    "continuity_verified",
    "identity_verified",
    "recognition_calibrated",
    "hp_calibrated",
    "event_coverage_confirmed",
    "formal_evidence_authorized",
    "probability_update_authorized",
    "formal_candidate_elimination_authorized",
    "usable_for_inference",
    "execution_authorized",
    "ready_for_execution",
)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def require_keys(value, keys, name):
    require(type(value) is dict, name + ": invalid object")
    require(set(value) == set(keys), name + ": invalid fields")


def valid_text(value):
    return (
        type(value) is str
        and bool(value.strip())
        and len(value) <= 256
    )


def valid_integer(value):
    return (
        type(value) is int
        and 0 <= value <= MAX_SAFE_INTEGER
    )


def valid_range(value):
    if type(value) is not list or len(value) != 2:
        return False

    for number in value:
        if type(number) not in (int, float):
            return False
        if not 0 <= number <= 100:
            return False
        if not math.isfinite(number):
            return False

    return value[0] <= value[1]


def safety_metadata():
    return {
        "diagnostic_only": True,
        "formal_evidence": None,
        **{name: False for name in SAFETY_FLAGS},
    }


def create_observation_envelope(
    *,
    battle_id,
    stream_id,
    sequence,
    image_sha256,
    screen="unknown",
    continuity_confirmed=False,
    own_species=None,
    own_current_hp=None,
    own_max_hp=None,
    enemy_species=None,
    enemy_subject_id=None,
    enemy_appearance_id=None,
    enemy_current_hp_range=None,
    last_available_reference=None,
    reference_is_stale=False,
    actor_candidate=None,
    move_candidate=None,
):
    envelope = {
        "schema_version": SCHEMA_VERSION,
        "mode": "diagnostic_observation",
        "capture": {
            "battle_id": battle_id,
            "stream_id": stream_id,
            "sequence": sequence,
            "image_sha256": image_sha256,
            "continuity_confirmed": continuity_confirmed,
        },
        "screen": screen,
        "own": {
            "species": own_species,
            "current_hp": own_current_hp,
            "max_hp": own_max_hp,
        },
        "enemy": {
            "species": enemy_species,
            "subject_id": enemy_subject_id,
            "appearance_id": enemy_appearance_id,
            "current_hp_range": enemy_current_hp_range,
            "last_available_reference": last_available_reference,
            "reference_is_stale": reference_is_stale,
        },
        "message": {
            "actor_candidate": actor_candidate,
            "move_candidate": move_candidate,
            "message_candidate": (
                actor_candidate is not None
                and move_candidate is not None
            ),
        },
        "diagnostics": {
            "hp_change": None,
            "temporal_association": None,
        },
        **safety_metadata(),
    }

    validate_observation_envelope(envelope)
    return deepcopy(envelope)


def validate_observation_envelope(envelope):
    require_keys(
        envelope,
        (
            "schema_version", "mode", "capture", "screen",
            "own", "enemy", "message", "diagnostics",
            "diagnostic_only", "formal_evidence",
            *SAFETY_FLAGS,
        ),
        "envelope",
    )

    require(
        type(envelope["schema_version"]) is int
        and envelope["schema_version"] == SCHEMA_VERSION,
        "Invalid schema version",
    )

    require(
        envelope["mode"] == "diagnostic_observation",
        "Invalid mode",
    )

    require(
        envelope["diagnostic_only"] is True,
        "Diagnostic mode required",
    )

    require(
        envelope["formal_evidence"] is None,
        "Formal evidence prohibited",
    )

    for flag in SAFETY_FLAGS:
        require(envelope[flag] is False, "Unsafe flag: " + flag)

    capture = envelope["capture"]

    require_keys(
        capture,
        (
            "battle_id", "stream_id", "sequence",
            "image_sha256", "continuity_confirmed",
        ),
        "capture",
    )

    for field in ("battle_id", "stream_id"):
        require(valid_text(capture[field]), "Invalid " + field)

    require(valid_integer(capture["sequence"]), "Invalid sequence")

    require(
        type(capture["image_sha256"]) is str
        and re.fullmatch(
            r"[0-9a-f]{64}", capture["image_sha256"]
        ) is not None,
        "Invalid image hash",
    )

    require(
        type(capture["continuity_confirmed"]) is bool,
        "Invalid continuity flag",
    )

    screen = envelope["screen"]
    require(valid_text(screen), "Invalid screen")

    own = envelope["own"]

    require_keys(
        own,
        ("species", "current_hp", "max_hp"),
        "own",
    )

    require(
        own["species"] is None or valid_text(own["species"]),
        "Invalid own species",
    )

    current = own["current_hp"]
    maximum = own["max_hp"]

    require(
        (current is None) == (maximum is None),
        "Incomplete own HP",
    )

    if current is not None:
        require(valid_integer(current), "Invalid own current HP")
        require(valid_integer(maximum), "Invalid own maximum HP")
        require(1 <= maximum <= 714, "Invalid maximum HP")
        require(current <= maximum, "Own HP exceeds maximum")
        require(own["species"] is not None, "Missing own species")

    enemy = envelope["enemy"]

    require_keys(
        enemy,
        (
            "species", "subject_id", "appearance_id",
            "current_hp_range", "last_available_reference",
            "reference_is_stale",
        ),
        "enemy",
    )

    for field in ("species", "subject_id"):
        require(
            enemy[field] is None or valid_text(enemy[field]),
            "Invalid enemy " + field,
        )

    appearance = enemy["appearance_id"]

    require(
        appearance is None or valid_integer(appearance),
        "Invalid appearance ID",
    )

    identity = (
        enemy["species"],
        enemy["subject_id"],
        appearance,
    )

    identity_complete = all(value is not None for value in identity)

    hp_range = enemy["current_hp_range"]
    reference = enemy["last_available_reference"]
    stale = enemy["reference_is_stale"]

    require(type(stale) is bool, "Invalid stale flag")

    if hp_range is not None:
        require(identity_complete, "Missing enemy identity")
        require(valid_range(hp_range), "Invalid enemy HP range")
        require(not stale, "Current HP cannot be stale")

    if reference is not None:
        require(identity_complete, "Missing reference identity")

        require_keys(
            reference,
            (
                "battle_id", "stream_id", "subject_id",
                "species", "appearance_id", "sequence",
                "diagnostic_percent_range",
            ),
            "reference",
        )

        for field in ("battle_id", "stream_id"):
            require(
                reference[field] == capture[field],
                "Reference capture identity mismatch",
            )

        for field in ("species", "subject_id", "appearance_id"):
            require(
                reference[field] == enemy[field],
                "Reference enemy identity mismatch",
            )

        require(
            valid_integer(reference["appearance_id"]),
            "Invalid reference appearance ID",
        )

        require(
            valid_integer(reference["sequence"]),
            "Invalid reference sequence",
        )

        require(
            reference["sequence"] <= capture["sequence"],
            "Reference from future sequence",
        )

        require(
            valid_range(reference["diagnostic_percent_range"]),
            "Invalid reference HP range",
        )

        if stale:
            require(hp_range is None, "Stale reference used as current")
            require(
                reference["sequence"] < capture["sequence"],
                "Stale reference must precede current capture",
            )
            require(
                capture["continuity_confirmed"] is True,
                "Stale reference without supplied continuity",
            )
        else:
            require(hp_range is not None, "Reference must be stale")
            require(
                reference["sequence"] == capture["sequence"],
                "Non-current reference",
            )
            require(
                reference["diagnostic_percent_range"] == hp_range,
                "Current reference mismatch",
            )

    else:
        require(not stale, "Stale flag without reference")

    message = envelope["message"]

    require_keys(
        message,
        ("actor_candidate", "move_candidate", "message_candidate"),
        "message",
    )

    actor = message["actor_candidate"]
    move = message["move_candidate"]

    require(
        actor is None or actor in ("own", "enemy"),
        "Invalid actor",
    )

    require(
        move is None or valid_text(move),
        "Invalid move",
    )

    require(
        actor is None or move is not None,
        "Actor without move",
    )

    require(
        type(message["message_candidate"]) is bool
        and message["message_candidate"] ==
            (actor is not None and move is not None),
        "Invalid message candidate flag",
    )

    hp_allowed = (
        screen in SUPPORTED_HP_SCREENS
        and move is None
        and actor is None
    )

    if not hp_allowed:
        require(current is None, "Own HP unavailable on this screen")
        require(hp_range is None, "Enemy HP unavailable on this screen")

    require_keys(
        envelope["diagnostics"],
        ("hp_change", "temporal_association"),
        "diagnostics",
    )

    for value in envelope["diagnostics"].values():
        require(value is None, "Diagnostic payload not supported yet")

    return True
