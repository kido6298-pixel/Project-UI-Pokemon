"""Bounded multi-frame diagnostic message/HP association.

A complete supplied frame sequence is not proof of
complete battle-event coverage.
"""

from copy import deepcopy

from dolphin_adapter.hp_observation_timeline import (
    validate_record,
    diagnostic_bounds,
    compare_hp_observations
)

from dolphin_adapter.message_hp_association import (
    validate_message,
    associate_message_hp
)

from dolphin_adapter.message_event_timeline import (
    safety_metadata
)

MAX_WINDOW_FRAMES = 120

IDENTITY_FIELDS = (
    "battle_id",
    "subject_id",
    "species",
    "appearance_id"
)


def associate_message_hp_window(
    hp_records,
    message_records,
    *,
    target_side,
    shared_sequence_confirmed=False,
    max_frames=MAX_WINDOW_FRAMES
):

    if target_side not in ("own", "enemy"):
        raise ValueError("Invalid target side")

    if type(shared_sequence_confirmed) is not bool:
        raise ValueError("Invalid shared sequence flag")

    if (
        type(max_frames) is not int
        or not 2 <= max_frames <= MAX_WINDOW_FRAMES
    ):
        raise ValueError("Invalid window capacity")

    if not isinstance(hp_records, (list, tuple)):
        raise ValueError("Invalid HP records")

    if not isinstance(message_records, (list, tuple)):
        raise ValueError("Invalid message records")

    if not 2 <= len(hp_records) <= max_frames:
        raise ValueError("Invalid HP window length")

    if len(message_records) > max_frames:
        raise ValueError("Message window capacity exceeded")

    for record in hp_records:
        validate_record(record)

    for record in message_records:
        validate_message(record)

    first = hp_records[0]
    last = hp_records[-1]

    result = {
        "schema_version": 1,
        "battle_id": first["battle_id"],
        "subject_id": first["subject_id"],
        "species": first["species"],
        "appearance_id": first["appearance_id"],
        "target_side": target_side,
        "first_sequence": first["sequence"],
        "last_sequence": last["sequence"],
        "frame_count": len(hp_records),
        "classification": "held",
        "association_candidate": False,
        "message_candidate": None,
        "diagnostic_delta_percentage_points": None,
        "adjacent_transitions": [],
        "adjacent_association": None,
        "observed_sequence_complete": False,
        "message_identity_consistent": False,
        "hp_direction_consistent": False,
        "shared_sequence_confirmed": (
            shared_sequence_confirmed
        ),
        "recognition_dropout_count": 0,
        "direct_damage_candidate": False,
        "cause_verified": False,
        "actual_damage_verified": False,
        "formal_evidence": None,
        "probability_update_authorized": False,
        "formal_candidate_elimination_authorized": False,
        "reasons": [],
        **safety_metadata()
    }

    def held(reason):
        result["reasons"].append(reason)
        return deepcopy(result)

    if not shared_sequence_confirmed:
        return held("shared_sequence_unconfirmed")

    for index, record in enumerate(hp_records):

        if any(
            record[field] != first[field]
            for field in IDENTITY_FIELDS
        ):
            return held("hp_identity_changed")

        if record["sequence"] != first["sequence"] + index:
            return held("hp_sequence_gap_or_reordering")

        if not record["continuity_confirmed"]:
            return held("hp_continuity_unconfirmed")

        if record["observation"].get("quality") != "contiguous":
            return held("hp_quality_insufficient")

    bounds = [
        diagnostic_bounds(record["observation"])
        for record in hp_records
    ]

    if any(value is None for value in bounds):
        return held("hp_range_missing")

    by_sequence = {}

    for record in message_records:

        if record["battle_id"] != first["battle_id"]:
            return held("foreign_battle_message")

        sequence = record["sequence"]

        if not first["sequence"] <= sequence <= last["sequence"]:
            return held("message_outside_window")

        if sequence in by_sequence:
            return held("duplicate_message_sequence")

        by_sequence[sequence] = record

    expected_sequences = set(
        range(
            first["sequence"],
            last["sequence"] + 1
        )
    )

    if set(by_sequence) != expected_sequences:
        return held("message_sequence_incomplete")

    result["observed_sequence_complete"] = True

    ordered = [
        by_sequence[sequence]
        for sequence in sorted(by_sequence)
    ]

    if ordered[0]["classification"] != "new_diagnostic_candidate":
        return held("message_start_not_established")

    initial = ordered[0]

    actor = initial["actor_candidate"]
    move = initial["move_candidate"]
    candidate_id = initial["candidate_id"]

    if actor == target_side:
        return held("same_side_hp_change")

    for record in ordered[1:]:

        classification = record["classification"]

        if classification == "held":

            if (
                record.get("actor_candidate") is not None
                or record.get("move_candidate") is not None
                or record.get("candidate_id") is not None
                or record.get("new_message_candidate") is not False
            ):
                return held("ambiguous_held_message")

            reasons = record.get("reasons")

            if reasons != [
                "recognition_missing_or_ambiguous"
            ]:
                return held("unsafe_message_dropout")

            result["recognition_dropout_count"] += 1
            continue

        if classification != "duplicate_suppressed":
            return held("additional_message_or_boundary")

        if (
            record["candidate_id"] != candidate_id
            or record["actor_candidate"] != actor
            or record["move_candidate"] != move
        ):
            return held("message_identity_changed")

    result["message_identity_consistent"] = True

    # Check all observed ranges, not just adjacent pairs.
    # A later range above an earlier range establishes
    # an incompatible increase even if adjacent ranges overlap.

    minimum_upper = bounds[0][1]

    for lower, upper in bounds[1:]:

        if lower > minimum_upper + 1e-9:
            return held("hp_increase_inside_window")

        minimum_upper = min(
            minimum_upper,
            upper
        )

    for previous, current in zip(
        hp_records,
        hp_records[1:]
    ):

        transition = compare_hp_observations(
            previous,
            current
        )

        result["adjacent_transitions"].append(
            transition
        )

        if transition["classification"] not in (
            "decrease",
            "same_observed_range",
            "overlapping_ranges"
        ):
            return held("incompatible_hp_transition")

    result["hp_direction_consistent"] = True

    delta_lower = bounds[-1][0] - bounds[0][1]
    delta_upper = bounds[-1][1] - bounds[0][0]

    if delta_upper >= -1e-9:
        return held("net_hp_decrease_not_established")

    # Reuse the existing adjacent association when applicable.
    # Never fabricate adjacent sequence IDs for longer windows.

    if len(hp_records) == 2:

        adjacent = associate_message_hp(
            first,
            last,
            ordered,
            target_side=target_side,
            shared_sequence_confirmed=True
        )

        result["adjacent_association"] = adjacent

        if not adjacent["association_candidate"]:
            return held("adjacent_association_held")

    result["classification"] = (
        "window_temporal_association_candidate"
    )

    result["association_candidate"] = True

    result["message_candidate"] = {
        "candidate_id": candidate_id,
        "actor_candidate": actor,
        "move_candidate": move,
        "sequence": initial["sequence"]
    }

    result["diagnostic_delta_percentage_points"] = [
        delta_lower,
        delta_upper
    ]

    result["reasons"].extend([
        "temporal_association_only",
        "message_execution_unverified",
        "hp_calibration_unverified",
        "damage_cause_unverified",
        "event_coverage_unconfirmed",
        "formal_inference_disabled"
    ])

    return deepcopy(result)