"""Read-only association of diagnostic messages and HP changes.

Temporal association does not establish damage causation.
All formal inference and execution remain disabled.
"""

from copy import deepcopy

from dolphin_adapter.hp_observation_timeline import (
    compare_hp_observations
)

from dolphin_adapter.hp_change_attribution import (
    attribute_hp_change
)

from dolphin_adapter.message_event_timeline import (
    safety_metadata
)


def validate_message(record):

    if not isinstance(record, dict):
        raise ValueError("Invalid message record")

    battle_id = record.get("battle_id")

    if (
        not isinstance(battle_id, str)
        or not battle_id.strip()
    ):
        raise ValueError("Invalid message battle ID")

    sequence = record.get("sequence")

    if type(sequence) is not int or sequence < 0:
        raise ValueError("Invalid message sequence")

    classification = record.get("classification")

    if classification not in (
        "new_diagnostic_candidate",
        "duplicate_suppressed",
        "diagnostic_boundary",
        "held"
    ):
        raise ValueError("Invalid message classification")

    if classification in (
        "new_diagnostic_candidate",
        "duplicate_suppressed"
    ):

        candidate_id = record.get("candidate_id")

        if type(candidate_id) is not int or candidate_id < 1:
            raise ValueError("Invalid candidate ID")

        if record.get("actor_candidate") not in (
            "own", "enemy"
        ):
            raise ValueError("Invalid message actor")

        move = record.get("move_candidate")

        if not isinstance(move, str) or not move.strip():
            raise ValueError("Invalid message move")

        expected_new = (
            classification == "new_diagnostic_candidate"
        )

        if record.get("new_message_candidate") is not expected_new:
            raise ValueError("Inconsistent candidate flag")


def associate_message_hp(
    previous,
    current,
    message_records,
    *,
    target_side,
    shared_sequence_confirmed=False
):

    if target_side not in ("own", "enemy"):
        raise ValueError("Invalid target side")

    if type(shared_sequence_confirmed) is not bool:
        raise ValueError("Invalid shared sequence flag")

    if not isinstance(message_records, (list, tuple)):
        raise ValueError("Invalid message records")

    transition = compare_hp_observations(
        previous,
        current
    )

    result = {
        "schema_version": 1,
        "battle_id": current["battle_id"],
        "subject_id": current["subject_id"],
        "species": current["species"],
        "appearance_id": current["appearance_id"],
        "target_side": target_side,
        "previous_sequence": previous["sequence"],
        "current_sequence": current["sequence"],
        "classification": "held",
        "transition": transition,
        "message_candidate": None,
        "association_candidate": False,
        "direct_damage_candidate": False,
        "cause_verified": False,
        "actual_damage_verified": False,
        "shared_sequence_confirmed": shared_sequence_confirmed,
        "attribution": None,
        "formal_evidence": None,
        "probability_update_authorized": False,
        "formal_candidate_elimination_authorized": False,
        "reasons": [],
        **safety_metadata()
    }

    for record in message_records:
        validate_message(record)

    if not shared_sequence_confirmed:

        result["reasons"].append(
            "shared_sequence_unconfirmed"
        )

        return result

    if transition["classification"] != "decrease":

        result["reasons"].append(
            "hp_decrease_not_established"
        )

        return result

    if any(
        record["battle_id"] != current["battle_id"]
        for record in message_records
    ):

        result["reasons"].append(
            "foreign_battle_message"
        )

        return result

    lower = previous["sequence"]
    upper = current["sequence"]

    relevant = [
        record for record in message_records
        if lower <= record["sequence"] <= upper
    ]

    by_sequence = {}

    for record in relevant:

        sequence = record["sequence"]

        if (
            sequence in by_sequence
            and by_sequence[sequence] != record
        ):

            result["reasons"].append(
                "conflicting_message_sequence"
            )

            return result

        by_sequence[sequence] = record

    relevant = [
        by_sequence[key]
        for key in sorted(by_sequence)
    ]

    if any(
        record["classification"] in (
            "held", "diagnostic_boundary"
        )
        for record in relevant
    ):

        result["reasons"].append(
            "uncertain_message_interval"
        )

        return result

    candidates = {}

    for record in relevant:

        candidate_id = record["candidate_id"]

        signature = (
            record["actor_candidate"],
            record["move_candidate"]
        )

        if candidate_id not in candidates:

            candidates[candidate_id] = {
                "signature": signature,
                "new_records": []
            }

        entry = candidates[candidate_id]

        if entry["signature"] != signature:

            result["reasons"].append(
                "conflicting_candidate_identity"
            )

            return result

        if record["classification"] == (
            "new_diagnostic_candidate"
        ):

            entry["new_records"].append(record)

    if len(candidates) != 1:

        result["reasons"].append(
            "missing_or_multiple_message_candidates"
        )

        return result

    entry = next(iter(candidates.values()))

    if len(entry["new_records"]) != 1:

        result["reasons"].append(
            "message_start_not_established"
        )

        return result

    message = entry["new_records"][0]

    if message["sequence"] != lower:

        result["reasons"].append(
            "message_not_observed_before_hp_change"
        )

        return result

    actor, move = entry["signature"]

    if actor == target_side:

        result["reasons"].append(
            "same_side_hp_change"
        )

        return result

    result["classification"] = (
        "temporal_association_candidate"
    )

    result["association_candidate"] = True

    result["message_candidate"] = {
        "candidate_id": message["candidate_id"],
        "sequence": message["sequence"],
        "actor_candidate": actor,
        "move_candidate": move
    }

    # Do not label an observed message as a verified hit.
    # BI-007 receives an unknown, unverified event context.

    event = {
        "event_id": (
            "diagnostic-message-"
            + str(message["candidate_id"])
        ),
        "battle_id": current["battle_id"],
        "subject_id": current["subject_id"],
        "species": current["species"],
        "appearance_id": current["appearance_id"],
        "previous_sequence": lower,
        "current_sequence": upper,
        "kind": "unknown",
        "observed": False
    }

    result["attribution"] = attribute_hp_change(
        previous,
        current,
        [event],
        event_coverage_confirmed=False
    )

    result["reasons"].extend([
        "message_execution_unverified",
        "damage_cause_unverified",
        "event_coverage_unconfirmed",
        "hp_calibration_unverified",
        "formal_inference_disabled"
    ])

    return deepcopy(result)