"""Bounded diagnostic message timeline.

Recognition candidates are not verified battle events.
Missing recognition never confirms a message boundary.
"""

from collections import deque
from copy import deepcopy

SAFETY_FLAGS = (
    "actor_verified",
    "move_execution_verified",
    "damage_verified",
    "recognition_calibrated",
    "event_coverage_confirmed",
    "formal_event_authorized",
    "usable_for_inference",
    "execution_authorized",
    "ready_for_execution"
)


def safety_metadata():

    return {
        "diagnostic_only": True,
        **{field: False for field in SAFETY_FLAGS}
    }


def validate_frame(frame):

    if not isinstance(frame, dict):
        raise ValueError("Invalid frame")

    battle_id = frame.get("battle_id")

    if (
        not isinstance(battle_id, str)
        or not battle_id.strip()
    ):
        raise ValueError("Invalid battle ID")

    sequence = frame.get("sequence")

    if type(sequence) is not int or sequence < 0:
        raise ValueError("Invalid sequence")

    for field in (
        "continuity_confirmed",
        "boundary_observed"
    ):
        if type(frame.get(field)) is not bool:
            raise ValueError("Invalid flag: " + field)

    recognition = frame.get("recognition")

    if not isinstance(recognition, dict):
        raise ValueError("Invalid recognition")

    move = recognition.get("move_candidate")
    actor = recognition.get("actor_candidate")

    if move is not None and (
        not isinstance(move, str)
        or not move.strip()
    ):
        raise ValueError("Invalid move")

    if actor not in (None, "own", "enemy"):
        raise ValueError("Invalid actor")

    if actor is not None and move is None:
        raise ValueError("Actor without move")

    candidate = recognition.get("message_candidate")

    if type(candidate) is not bool:
        raise ValueError("Invalid candidate flag")

    if candidate != (
        move is not None and actor is not None
    ):
        raise ValueError("Inconsistent recognition")

    if frame["boundary_observed"] and (
        move is not None or actor is not None
    ):
        raise ValueError("Boundary with active message")

    return (
        (actor, move)
        if candidate
        else None
    )


class MessageEventTimeline:

    def __init__(self, battle_id, max_records=1024):

        if (
            not isinstance(battle_id, str)
            or not battle_id.strip()
        ):
            raise ValueError("Invalid battle ID")

        if (
            type(max_records) is not int
            or max_records < 2
        ):
            raise ValueError("Invalid record limit")

        self._battle_id = battle_id
        self._records = deque(maxlen=max_records)
        self._candidates = deque(maxlen=max_records)
        self._last_sequence = None
        self._active = None
        self._candidate_count = 0
        self._duplicate_count = 0
        self._held_count = 0
        self._continuity_broken = False

    def append(self, frame):

        signature = validate_frame(frame)

        if frame["battle_id"] != self._battle_id:
            raise ValueError("Battle identity mismatch")

        sequence = frame["sequence"]

        if (
            self._last_sequence is not None
            and sequence <= self._last_sequence
        ):
            raise ValueError("Non-increasing sequence")

        result = {
            "schema_version": 1,
            "battle_id": self._battle_id,
            "sequence": sequence,
            "classification": "held",
            "candidate_id": None,
            "new_message_candidate": False,
            "actor_candidate": (
                signature[0] if signature else None
            ),
            "move_candidate": (
                signature[1] if signature else None
            ),
            "boundary_verified": False,
            "reasons": [],
            **safety_metadata()
        }

        gap = (
            self._last_sequence is not None
            and sequence != self._last_sequence + 1
        )

        if gap or not frame["continuity_confirmed"]:

            self._continuity_broken = True

            result["reasons"].append(
                "sequence_gap"
                if gap
                else "continuity_unconfirmed"
            )

        elif frame["boundary_observed"]:

            self._active = None
            self._continuity_broken = False

            result["classification"] = (
                "diagnostic_boundary"
            )

            result["reasons"].append(
                "external_boundary_label_unverified"
            )

        elif self._continuity_broken:

            result["reasons"].append(
                "awaiting_diagnostic_boundary"
            )

        elif signature is None:

            result["reasons"].append(
                "recognition_missing_or_ambiguous"
            )

        elif self._active is not None:

            if self._active["signature"] == signature:

                result["classification"] = (
                    "duplicate_suppressed"
                )

                result["candidate_id"] = (
                    self._active["candidate_id"]
                )

                self._duplicate_count += 1

            else:

                result["reasons"].append(
                    "message_changed_without_boundary"
                )

                self._continuity_broken = True

        else:

            self._candidate_count += 1

            candidate_id = self._candidate_count

            self._active = {
                "signature": signature,
                "candidate_id": candidate_id
            }

            result["classification"] = (
                "new_diagnostic_candidate"
            )

            result["candidate_id"] = candidate_id
            result["new_message_candidate"] = True

            result["reasons"].append(
                "message_execution_unverified"
            )

            self._candidates.append(
                deepcopy(result)
            )

        if result["classification"] == "held":
            self._held_count += 1

        self._last_sequence = sequence

        self._records.append(
            deepcopy(result)
        )

        return deepcopy(result)

    def snapshot(self):

        return {
            "schema_version": 1,
            "battle_id": self._battle_id,
            "last_sequence": self._last_sequence,
            "record_count": len(self._records),
            "retained_candidate_count": len(
                self._candidates
            ),
            "total_candidate_count": (
                self._candidate_count
            ),
            "duplicate_count": self._duplicate_count,
            "held_count": self._held_count,
            "continuity_broken": (
                self._continuity_broken
            ),
            "active_candidate_id": (
                self._active["candidate_id"]
                if self._active else None
            ),
            "records": deepcopy(
                list(self._records)
            ),
            "candidates": deepcopy(
                list(self._candidates)
            ),
            **safety_metadata()
        }