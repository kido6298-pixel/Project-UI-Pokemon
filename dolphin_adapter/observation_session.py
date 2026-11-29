"""Bounded read-only diagnostic observation session.

Supplied identity and continuity are not proof of real-world
capture provenance or complete battle event coverage.
"""

from collections import deque
from copy import deepcopy

from dolphin_adapter.observation_envelope import (
    validate_observation_envelope,
    valid_text,
    valid_integer,
    safety_metadata,
)


MAX_HISTORY = 4096
DEFAULT_HISTORY = 120


def enemy_identity(envelope):
    enemy = envelope["enemy"]

    values = (
        enemy["species"],
        enemy["subject_id"],
        enemy["appearance_id"],
    )

    if any(value is None for value in values):
        return None

    return values


class ObservationSession:

    def __init__(
        self,
        battle_id,
        stream_id,
        *,
        max_records=DEFAULT_HISTORY,
        max_reference_age=DEFAULT_HISTORY,
    ):
        if not valid_text(battle_id):
            raise ValueError("Invalid battle ID")

        if not valid_text(stream_id):
            raise ValueError("Invalid stream ID")

        if (
            type(max_records) is not int
            or not 2 <= max_records <= MAX_HISTORY
        ):
            raise ValueError("Invalid history capacity")

        if (
            type(max_reference_age) is not int
            or not 1 <= max_reference_age <= MAX_HISTORY
        ):
            raise ValueError("Invalid reference age")

        self._battle_id = battle_id
        self._stream_id = stream_id
        self._max_records = max_records
        self._max_reference_age = max_reference_age

        self._records = deque(maxlen=max_records)
        self._last_sequence = None
        self._last_identity = None
        self._reference = None
        self._total_records = 0
        self._reset_count = 0

    def append(
        self,
        envelope,
        *,
        continuity_confirmed=False,
    ):
        validate_observation_envelope(envelope)

        if type(continuity_confirmed) is not bool:
            raise ValueError("Invalid continuity flag")

        capture = envelope["capture"]
        enemy = envelope["enemy"]

        if capture["battle_id"] != self._battle_id:
            raise ValueError("Foreign battle")

        if capture["stream_id"] != self._stream_id:
            raise ValueError("Foreign stream")

        sequence = capture["sequence"]

        if (
            self._last_sequence is not None
            and sequence <= self._last_sequence
        ):
            raise ValueError("Non-increasing sequence")

        if (
            enemy["last_available_reference"] is not None
            or enemy["reference_is_stale"]
        ):
            raise ValueError("External reference prohibited")

        if capture["continuity_confirmed"]:
            raise ValueError("External continuity prohibited")

        identity = enemy_identity(envelope)

        adjacent = (
            self._last_sequence is not None
            and sequence == self._last_sequence + 1
        )

        same_identity = (
            identity is not None
            and identity == self._last_identity
        )

        screen = envelope["screen"]

        supported = screen in (
            "battle_command",
            "battle_move",
            "unknown",
        )

        linked = (
            adjacent
            and continuity_confirmed
            and same_identity
            and supported
        )

        reasons = []

        if self._last_sequence is None:
            reasons.append("initial_observation")
        elif not adjacent:
            reasons.append("sequence_gap")

        if not continuity_confirmed:
            reasons.append("continuity_unconfirmed")

        if identity is None:
            reasons.append("identity_unavailable")
        elif not same_identity:
            reasons.append("identity_changed_or_initial")

        if not supported:
            reasons.append("unsupported_session_screen")

        reference = (
            deepcopy(self._reference)
            if linked
            else None
        )

        if (
            reference is not None
            and sequence - reference["sequence"]
                > self._max_reference_age
        ):
            reference = None
            reasons.append("reference_expired")

        result = deepcopy(envelope)
        result["capture"]["continuity_confirmed"] = linked

        output_enemy = result["enemy"]
        current_range = output_enemy["current_hp_range"]

        if current_range is not None:
            reference = {
                "battle_id": self._battle_id,
                "stream_id": self._stream_id,
                "species": output_enemy["species"],
                "subject_id": output_enemy["subject_id"],
                "appearance_id": output_enemy["appearance_id"],
                "sequence": sequence,
                "diagnostic_percent_range":
                    deepcopy(current_range),
            }

        output_enemy["last_available_reference"] = (
            deepcopy(reference)
        )

        output_enemy["reference_is_stale"] = (
            current_range is None
            and reference is not None
        )

        validate_observation_envelope(result)

        reset = (
            self._last_sequence is not None
            and not linked
        )

        record = {
            "schema_version": 1,
            "observation": result,
            "session_linked": linked,
            "identity_or_continuity_reset": reset,
            "reference_age": (
                sequence - reference["sequence"]
                if reference is not None
                else None
            ),
            "reasons": reasons,
            **safety_metadata(),
        }

        # Commit state only after successful validation.
        self._records.append(deepcopy(record))
        self._reference = deepcopy(reference)
        self._last_sequence = sequence
        self._last_identity = (
            identity if supported else None
        )
        self._total_records += 1

        if reset:
            self._reset_count += 1

        return deepcopy(record)

    def snapshot(self):
        return deepcopy({
            "schema_version": 1,
            "battle_id": self._battle_id,
            "stream_id": self._stream_id,
            "last_sequence": self._last_sequence,
            "retained_records": len(self._records),
            "total_records": self._total_records,
            "reset_count": self._reset_count,
            "max_records": self._max_records,
            "max_reference_age": self._max_reference_age,
            "records": list(self._records),
            **safety_metadata(),
        })
