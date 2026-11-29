"""Diagnostic attribution of HP observation changes.

Event labels are externally supplied observations.
This module does not verify actual damage or authorize inference.
"""

from copy import deepcopy

from dolphin_adapter.hp_observation_timeline import (
    compare_hp_observations
)


DAMAGE_KINDS = frozenset({
    "direct_damage",
    "residual_damage",
    "recoil_damage",
    "entry_hazard"
})

RECOVERY_KINDS = frozenset({
    "recovery"
})

SUPPORTED_KINDS = (
    DAMAGE_KINDS
    | RECOVERY_KINDS
    | {"unknown"}
)


def validate_event(event):

    if not isinstance(event, dict):
        raise ValueError("Invalid event")

    for field in (
        "event_id",
        "battle_id",
        "subject_id",
        "species"
    ):
        value = event.get(field)

        if not isinstance(value, str) or not value.strip():
            raise ValueError("Invalid " + field)

    for field in (
        "previous_sequence",
        "current_sequence",
        "appearance_id"
    ):
        value = event.get(field)

        if type(value) is not int or value < 0:
            raise ValueError("Invalid " + field)

    if (
        event["current_sequence"]
        <= event["previous_sequence"]
    ):
        raise ValueError("Invalid event interval")

    kind = event.get("kind")

    if not isinstance(kind, str):
        raise ValueError("Invalid event kind")

    if kind not in SUPPORTED_KINDS:
        raise ValueError("Unsupported event kind")

    if type(event.get("observed")) is not bool:
        raise ValueError("Invalid observed flag")


def attribute_hp_change(
    previous,
    current,
    events,
    *,
    event_coverage_confirmed=False
):

    if type(event_coverage_confirmed) is not bool:
        raise ValueError("Invalid coverage flag")

    if not isinstance(events, (list, tuple)):
        raise ValueError("Invalid events")

    transition = compare_hp_observations(
        previous,
        current
    )

    result = {
        "schema_version": 1,
        "transition": transition,
        "classification": "unknown",
        "candidate_causes": [],
        "event_ids": [],
        "duplicate_event_count": 0,
        "excluded_event_count": 0,
        "event_coverage_confirmed": (
            event_coverage_confirmed
        ),
        "single_direct_damage_candidate": False,
        "cause_verified": False,
        "actual_damage_verified": False,
        "usable_for_inference": False,
        "diagnostic_only": True,
        "execution_authorized": False,
        "ready_for_execution": False,
        "reasons": []
    }

    unique = {}

    for event in events:

        validate_event(event)

        event_id = event["event_id"]

        if event_id in unique:

            if unique[event_id] != event:
                result["reasons"].append(
                    "conflicting_duplicate_event"
                )
            else:
                result["duplicate_event_count"] += 1

            continue

        unique[event_id] = deepcopy(event)

    relevant = []

    for event_id in sorted(unique):

        event = unique[event_id]

        matches_identity = all(
            event[field] == current[field]
            for field in (
                "battle_id",
                "subject_id",
                "species",
                "appearance_id"
            )
        )

        matches_interval = (
            event["previous_sequence"]
            == previous["sequence"]
            and event["current_sequence"]
            == current["sequence"]
        )

        if not matches_identity or not matches_interval:
            result["excluded_event_count"] += 1
            continue

        relevant.append(event)

    result["event_ids"] = [
        event["event_id"]
        for event in relevant
    ]

    kinds = sorted({
        event["kind"]
        for event in relevant
    })

    result["candidate_causes"] = kinds

    if result["reasons"]:
        return result

    direction = transition["classification"]

    if direction not in ("decrease", "increase"):
        result["reasons"].append(
            "hp_direction_unresolved"
        )
        return result

    if not event_coverage_confirmed:
        result["reasons"].append(
            "event_coverage_unconfirmed"
        )
        return result

    if not relevant:
        result["reasons"].append(
            "missing_relevant_events"
        )
        return result

    if any(
        not event["observed"]
        for event in relevant
    ):
        result["reasons"].append(
            "unobserved_event"
        )
        return result

    if "unknown" in kinds:
        result["reasons"].append(
            "unknown_event_cause"
        )
        return result

    if len(relevant) > 1:

        result["classification"] = "mixed"

        result["reasons"].append(
            "multiple_hp_events"
        )

    else:

        kind = kinds[0]

        if (
            direction == "decrease"
            and kind not in DAMAGE_KINDS
        ) or (
            direction == "increase"
            and kind not in RECOVERY_KINDS
        ):
            result["reasons"].append(
                "event_direction_mismatch"
            )
            return result

        result["classification"] = kind

        result["single_direct_damage_candidate"] = (
            kind == "direct_damage"
        )

    result["reasons"].extend([
        "external_event_labels_unverified",
        "uncalibrated_hp_observation",
        "actual_damage_unverified",
        "formal_inference_disabled"
    ])

    return result
