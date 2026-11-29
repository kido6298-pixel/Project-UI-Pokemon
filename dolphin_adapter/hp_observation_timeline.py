"""Diagnostic HP observation timeline.

Observations do not prove actual HP, damage causes,
Pokemon continuity, or permission to execute actions.
"""

from copy import deepcopy
from math import isfinite


def diagnostic_bounds(observation):

    if not isinstance(observation, dict):
        raise ValueError("Invalid observation")

    if observation.get("quality") not in (
        "contiguous",
        "low_or_unknown"
    ):
        return None

    bounds = observation.get(
        "diagnostic_percent_range"
    )

    if not isinstance(bounds, (list, tuple)):
        return None

    if len(bounds) != 2:
        raise ValueError("Invalid bounds length")

    if any(
        type(value) not in (int, float)
        or not isfinite(value)
        for value in bounds
    ):
        raise ValueError("Invalid bounds values")

    lower, upper = bounds

    if not 0 <= lower <= upper <= 100:
        raise ValueError("Invalid bounds")

    return [lower, upper]


def validate_record(record):

    if not isinstance(record, dict):
        raise ValueError("Invalid record")

    for field in (
        "battle_id",
        "subject_id",
        "species"
    ):
        value = record.get(field)

        if not isinstance(value, str) or not value.strip():
            raise ValueError("Invalid " + field)

    for field in (
        "sequence",
        "appearance_id"
    ):
        value = record.get(field)

        if type(value) is not int or value < 0:
            raise ValueError("Invalid " + field)

    if type(record.get("continuity_confirmed")) is not bool:
        raise ValueError("Invalid continuity flag")

    diagnostic_bounds(record.get("observation"))


def compare_hp_observations(previous, current):

    validate_record(previous)
    validate_record(current)

    if current["sequence"] <= previous["sequence"]:
        raise ValueError("Non-increasing sequence")

    result = {
        "schema_version": 1,
        "previous_sequence": previous["sequence"],
        "current_sequence": current["sequence"],
        "classification": "held",
        "previous_range": None,
        "current_range": None,
        "delta_percentage_points": None,
        "direction_verified": False,
        "actual_hp_change_verified": False,
        "cause": "unknown",
        "cause_verified": False,
        "usable_for_inference": False,
        "diagnostic_only": True,
        "execution_authorized": False,
        "ready_for_execution": False,
        "reasons": []
    }

    for field in (
        "battle_id",
        "subject_id",
        "species",
        "appearance_id"
    ):
        if previous[field] != current[field]:
            result["classification"] = "not_comparable"
            result["reasons"].append(
                "changed_" + field
            )

    if result["reasons"]:
        return result

    if not current["continuity_confirmed"]:
        result["reasons"].append(
            "continuity_unconfirmed"
        )
        return result

    if current["sequence"] != previous["sequence"] + 1:
        result["reasons"].append(
            "observation_sequence_gap"
        )
        return result

    before = diagnostic_bounds(
        previous["observation"]
    )

    after = diagnostic_bounds(
        current["observation"]
    )

    result["previous_range"] = before
    result["current_range"] = after

    if before is None or after is None:
        result["reasons"].append(
            "missing_diagnostic_range"
        )
        return result

    lower = after[0] - before[1]
    upper = after[1] - before[0]

    result["delta_percentage_points"] = [
        lower,
        upper
    ]

    epsilon = 1e-9

    if upper < -epsilon:
        classification = "decrease"

    elif lower > epsilon:
        classification = "increase"

    elif before == after:
        classification = "same_observed_range"

    else:
        classification = "overlapping_ranges"

    result["classification"] = classification

    result["reasons"].extend([
        "uncalibrated_hp_observation",
        "actual_hp_change_unverified",
        "change_cause_unverified"
    ])

    return result


class HPObservationTimeline:

    def __init__(self, max_records=1024):

        if (
            type(max_records) is not int
            or max_records < 2
        ):
            raise ValueError("Invalid record limit")

        self._max_records = max_records
        self._records = []
        self._transitions = []

    def append(self, record):

        validate_record(record)

        record = deepcopy(record)

        if self._records:

            previous = self._records[-1]

            transition = compare_hp_observations(
                previous,
                record
            )

        else:
            transition = None

        self._records.append(record)

        if transition is not None:
            self._transitions.append(transition)

        if len(self._records) > self._max_records:
            self._records.pop(0)
            self._transitions.pop(0)

        return deepcopy(transition)

    def snapshot(self):

        return {
            "schema_version": 1,
            "record_count": len(self._records),
            "transition_count": len(self._transitions),
            "records": deepcopy(self._records),
            "transitions": deepcopy(
                self._transitions
            ),
            "usable_for_inference": False,
            "diagnostic_only": True,
            "execution_authorized": False,
            "ready_for_execution": False
        }
