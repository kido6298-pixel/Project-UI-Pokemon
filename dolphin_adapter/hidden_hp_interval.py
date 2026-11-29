"""Diagnostic association across unavailable HP observations."""

from copy import deepcopy

from dolphin_adapter.hp_observation_timeline import (
    validate_record
)

from dolphin_adapter.hp_visibility_gate import (
    gate_hp_observation
)

from dolphin_adapter.message_hp_association import (
    validate_message
)

from dolphin_adapter.message_event_timeline import (
    safety_metadata
)

MAX_INTERVAL_FRAMES = 120

IDENTITY_FIELDS = (
    "battle_id",
    "subject_id",
    "species",
    "appearance_id"
)


def analyze_hidden_hp_interval(
    frames,
    *,
    target_side,
    shared_sequence_confirmed=False
):

    if target_side not in ("own", "enemy"):
        raise ValueError("Invalid target side")

    if type(shared_sequence_confirmed) is not bool:
        raise ValueError("Invalid shared sequence flag")

    if not isinstance(frames, (list, tuple)):
        raise ValueError("Invalid frames")

    if not 3 <= len(frames) <= MAX_INTERVAL_FRAMES:
        raise ValueError("Invalid interval length")

    for frame in frames:

        if not isinstance(frame, dict):
            raise ValueError("Invalid frame")

        stream = frame.get("stream_id")

        if not isinstance(stream, str) or not stream:
            raise ValueError("Invalid stream ID")

        if frame.get("target_side") not in (
            "own", "enemy"
        ):
            raise ValueError("Invalid frame target side")

        validate_record(frame["hp_record"])
        validate_message(frame["message_record"])

        if type(frame.get("message_candidate")) is not bool:
            raise ValueError("Invalid message flag")

    first = frames[0]["hp_record"]
    last = frames[-1]["hp_record"]

    result = {
        "schema_version": 1,
        "stream_id": frames[0]["stream_id"],
        "battle_id": first["battle_id"],
        "subject_id": first["subject_id"],
        "species": first["species"],
        "appearance_id": first["appearance_id"],
        "target_side": target_side,
        "first_sequence": first["sequence"],
        "last_sequence": last["sequence"],
        "frame_count": len(frames),
        "classification": "held",
        "association_candidate": False,
        "endpoint_comparison_available": False,
        "endpoint_direction": "unknown",
        "before_range": None,
        "after_range": None,
        "diagnostic_delta_percentage_points": None,
        "hidden_frame_count": 0,
        "message_candidate_count": 0,
        "message_candidates": [],
        "observed_sequence_complete": False,
        "shared_sequence_confirmed":
            shared_sequence_confirmed,
        "stream_provenance_verified": False,
        "target_identity_verified": False,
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

    gates = []
    messages = []

    for index, frame in enumerate(frames):

        hp = frame["hp_record"]
        message = frame["message_record"]

        if frame["stream_id"] != result["stream_id"]:
            return held("stream_identity_changed")

        if frame["target_side"] != target_side:
            return held("target_side_changed")

        if any(
            hp[field] != first[field]
            for field in IDENTITY_FIELDS
        ):
            return held("hp_identity_changed")

        if hp["sequence"] != first["sequence"] + index:
            return held("hp_sequence_gap_or_reordering")

        if not hp["continuity_confirmed"]:
            return held("hp_continuity_unconfirmed")

        if message["battle_id"] != hp["battle_id"]:
            return held("message_battle_mismatch")

        if message["sequence"] != hp["sequence"]:
            return held("message_sequence_mismatch")

        if frame["screen"] == "battle_switch":
            return held("switch_screen_inside_interval")

        recognized = message["classification"] in (
            "new_diagnostic_candidate",
            "duplicate_suppressed"
        )

        if recognized and not frame["message_candidate"]:
            return held("message_recognition_conflict")

        gate = gate_hp_observation(
            frame["screen"],
            hp["observation"],
            message_candidate=frame["message_candidate"]
        )

        gates.append(gate)
        messages.append(message)

    result["observed_sequence_complete"] = True

    if not gates[0]["observation_available"]:
        return held("initial_hp_unavailable")

    if not gates[-1]["observation_available"]:
        return held("final_hp_unavailable")

    if any(
        gate["observation_available"]
        for gate in gates[1:-1]
    ):
        return held("intermediate_hp_available")

    result["hidden_frame_count"] = len(frames) - 2

    before = gates[0]["diagnostic_percent_range"]
    after = gates[-1]["diagnostic_percent_range"]

    delta = [
        after[0] - before[1],
        after[1] - before[0]
    ]

    result["before_range"] = before
    result["after_range"] = after

    result["diagnostic_delta_percentage_points"] = delta
    result["endpoint_comparison_available"] = True

    if delta[1] < -1e-9:
        result["endpoint_direction"] = "decrease"

    elif delta[0] > 1e-9:
        result["endpoint_direction"] = "increase"

    else:
        result["endpoint_direction"] = "uncertain"

    if result["endpoint_direction"] != "decrease":
        return held("net_hp_decrease_not_established")

    candidates = {}

    for index, message in enumerate(messages):

        classification = message["classification"]

        if classification == "diagnostic_boundary":

            if index not in (0, len(messages) - 1):
                return held("internal_message_boundary")

            continue

        if classification == "held":

            if (
                message.get("actor_candidate") is not None
                or message.get("move_candidate") is not None
                or message.get("candidate_id") is not None
                or message.get("new_message_candidate") is not False
            ):
                return held("ambiguous_message_record")

            if message.get("reasons") != [
                "recognition_missing_or_ambiguous"
            ]:
                return held("unsafe_message_dropout")

            if frames[index]["message_candidate"]:
                return held("unresolved_recognized_message")

            continue

        candidate_id = message["candidate_id"]

        signature = {
            "candidate_id": candidate_id,
            "actor_candidate": message["actor_candidate"],
            "move_candidate": message["move_candidate"]
        }

        if classification == "new_diagnostic_candidate":

            if candidate_id in candidates:
                return held("repeated_candidate_start")

            candidates[candidate_id] = {
                **signature,
                "sequence": message["sequence"]
            }

        elif classification == "duplicate_suppressed":

            if candidate_id not in candidates:
                return held("candidate_start_missing")

            original = candidates[candidate_id]

            if any(
                original[key] != value
                for key, value in signature.items()
            ):
                return held("message_identity_changed")

    result["message_candidates"] = list(
        candidates.values()
    )

    result["message_candidate_count"] = len(
        candidates
    )

    if len(candidates) != 1:
        return held("single_message_not_established")

    candidate = next(iter(candidates.values()))

    if candidate["actor_candidate"] == target_side:
        return held("same_side_hp_change")

    if not (
        first["sequence"]
        < candidate["sequence"]
        < last["sequence"]
    ):
        return held("message_outside_hidden_interval")

    result["classification"] = (
        "hidden_interval_temporal_association_candidate"
    )

    result["association_candidate"] = True

    result["reasons"].extend([
        "endpoint_comparison_only",
        "intermediate_hp_unavailable",
        "message_execution_unverified",
        "event_coverage_unconfirmed",
        "stream_provenance_unverified",
        "hp_calibration_unverified",
        "damage_cause_unverified",
        "formal_inference_disabled"
    ])

    return deepcopy(result)