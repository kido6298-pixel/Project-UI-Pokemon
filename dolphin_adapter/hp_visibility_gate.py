"""Conservative HP observation screen gate.

Unavailable observations must never be interpreted
as low HP or as a confirmed HP change.
"""

from copy import deepcopy

from dolphin_adapter.hp_observation_timeline import (
    diagnostic_bounds,
    validate_record
)

SUPPORTED_SCREENS = frozenset((
    "battle_command",
    "battle_move"
))

IDENTITY_FIELDS = (
    "battle_id",
    "subject_id",
    "species",
    "appearance_id"
)


def gate_hp_observation(
    screen,
    observation,
    *,
    message_candidate=False
):

    if not isinstance(screen, str) or not screen:
        raise ValueError("Invalid screen")

    if type(message_candidate) is not bool:
        raise ValueError("Invalid message candidate")

    if not isinstance(observation, dict):
        raise ValueError("Invalid observation")

    bounds = diagnostic_bounds(observation)

    result = {
        "schema_version": 1,
        "screen": screen,
        "classification": "unavailable",
        "observation_available": False,
        "diagnostic_percent_range": None,
        "raw_quality": observation.get("quality"),
        "visibility_verified": False,
        "range_calibrated": False,
        "actual_hp_verified": False,
        "diagnostic_only": True,
        "usable_for_inference": False,
        "execution_authorized": False,
        "ready_for_execution": False,
        "reasons": []
    }

    if message_candidate:
        result["reasons"].append(
            "message_display_hp_unavailable"
        )

    elif screen not in SUPPORTED_SCREENS:
        result["reasons"].append(
            "unsupported_hp_screen"
        )

    elif observation.get("quality") != "contiguous":
        result["reasons"].append(
            "hp_quality_insufficient"
        )

    elif bounds is None:
        result["reasons"].append(
            "hp_range_unavailable"
        )

    else:
        result["classification"] = (
            "diagnostic_observation_candidate"
        )

        result["observation_available"] = True

        result["diagnostic_percent_range"] = list(
            bounds
        )

        result["reasons"].append(
            "hp_calibration_unverified"
        )

    return result


class HPVisibilityTracker:

    def __init__(self):

        self._last_sequence = None
        self._identity = None
        self._last_available = None
        self._unavailable_count = 0

    def append(
        self,
        record,
        screen,
        *,
        message_candidate=False
    ):

        validate_record(record)

        gate = gate_hp_observation(
            screen,
            record["observation"],
            message_candidate=message_candidate
        )

        sequence = record["sequence"]

        if (
            self._last_sequence is not None
            and sequence <= self._last_sequence
        ):
            raise ValueError(
                "Non-increasing sequence"
            )

        identity = tuple(
            record[field]
            for field in IDENTITY_FIELDS
        )

        reset = (
            identity != self._identity
            or not record["continuity_confirmed"]
            or (
                self._last_sequence is not None
                and sequence != self._last_sequence + 1
            )
        )

        if reset:
            self._last_available = None
            self._unavailable_count = 0

        previous = deepcopy(
            self._last_available
        )

        restored = False

        if gate["observation_available"]:

            restored = (
                previous is not None
                and self._unavailable_count > 0
            )

            self._last_available = {
                "sequence": sequence,
                "diagnostic_percent_range":
                    gate["diagnostic_percent_range"][:]
            }

            self._unavailable_count = 0

        else:
            self._unavailable_count += 1

        self._identity = identity
        self._last_sequence = sequence

        return {
            "schema_version": 1,
            "sequence": sequence,
            "gate": gate,
            "observation_restored_candidate": restored,
            "identity_or_continuity_reset": reset,
            "current_hp_range": deepcopy(
                gate["diagnostic_percent_range"]
            ),
            "last_available_reference": deepcopy(
                self._last_available
            ),
            "reference_is_stale": (
                not gate["observation_available"]
                and self._last_available is not None
            ),
            "previous_available_reference": previous,
            "unavailable_count":
                self._unavailable_count,
            "hp_change_verified": False,
            "damage_cause_verified": False,
            "event_coverage_confirmed": False,
            "formal_evidence": None,
            "probability_update_authorized": False,
            "usable_for_inference": False,
            "execution_authorized": False,
            "ready_for_execution": False
        }