"""Diagnostic command-screen message boundaries."""

from copy import deepcopy

from dolphin_adapter.battle_state import read_battle_state

from dolphin_adapter.actor_message_recognition import (
    ActorMoveMessageRecognizer
)

from dolphin_adapter.message_event_timeline import (
    MessageEventTimeline,
    validate_frame,
    safety_metadata
)


def classify_boundary_screen(state, recognition):

    if not isinstance(state, dict):
        raise ValueError("Invalid screen state")

    if not isinstance(recognition, dict):
        raise ValueError("Invalid recognition")

    screen = state.get("screen")

    if not isinstance(screen, str):
        raise ValueError("Invalid screen classification")

    move = recognition.get("move_candidate")
    actor = recognition.get("actor_candidate")

    conflict = (
        screen == "battle_command"
        and (
            move is not None
            or actor is not None
        )
    )

    eligible = (
        screen == "battle_command"
        and move is None
        and actor is None
        and recognition.get("message_candidate") is False
    )

    return {
        "screen": screen,
        "command_screen_candidate": eligible,
        "message_conflict": conflict,
        "boundary_verified": False,
        **safety_metadata()
    }


class MessageBoundaryDetector:

    def __init__(self, battle_id, stable_frames=2):

        if (
            not isinstance(battle_id, str)
            or not battle_id.strip()
        ):
            raise ValueError("Invalid battle ID")

        if (
            type(stable_frames) is not int
            or not 2 <= stable_frames <= 30
        ):
            raise ValueError("Invalid stability requirement")

        self._battle_id = battle_id
        self._stable_frames = stable_frames
        self._last_sequence = None
        self._command_run = 0
        self._latched = False
        self._boundary_count = 0

    def append(self, frame):

        validate_frame(frame)

        if frame["battle_id"] != self._battle_id:
            raise ValueError("Battle identity mismatch")

        if frame["boundary_observed"]:
            raise ValueError("External boundary not accepted")

        sequence = frame["sequence"]

        if (
            self._last_sequence is not None
            and sequence <= self._last_sequence
        ):
            raise ValueError("Non-increasing sequence")

        screen_result = classify_boundary_screen(
            frame.get("state"),
            frame["recognition"]
        )

        gap = (
            self._last_sequence is not None
            and sequence != self._last_sequence + 1
        )

        continuity = (
            frame["continuity_confirmed"]
            and not gap
        )

        result = {
            "schema_version": 1,
            "battle_id": self._battle_id,
            "sequence": sequence,
            "classification": "held",
            "boundary_observed": False,
            "boundary_verified": False,
            "stable_command_frames": 0,
            "reasons": [],
            **screen_result
        }

        if not continuity:

            self._command_run = 0

            result["reasons"].append(
                "sequence_gap"
                if gap
                else "continuity_unconfirmed"
            )

        elif screen_result["message_conflict"]:

            self._command_run = 0

            result["reasons"].append(
                "screen_message_conflict"
            )

        elif screen_result["command_screen_candidate"]:

            self._command_run = min(
                self._command_run + 1,
                self._stable_frames
            )

            if self._latched:

                result["classification"] = (
                    "boundary_duplicate_suppressed"
                )

            elif self._command_run >= self._stable_frames:

                self._latched = True
                self._boundary_count += 1

                result["classification"] = (
                    "diagnostic_boundary_candidate"
                )

                result["boundary_observed"] = True

                result["reasons"].append(
                    "command_screen_stability_unverified"
                )

            else:

                result["reasons"].append(
                    "awaiting_stable_command_screen"
                )

        else:

            self._command_run = 0

            # A recognized message or move selection
            # can reopen the diagnostic boundary gate.
            # Unknown screens alone cannot reopen it.

            if (
                frame["recognition"]["message_candidate"]
                or screen_result["screen"] == "battle_move"
            ):

                self._latched = False

            result["reasons"].append(
                "command_screen_not_established"
            )

        self._last_sequence = sequence

        result["stable_command_frames"] = (
            self._command_run
        )

        return result

    def snapshot(self):

        return {
            "schema_version": 1,
            "battle_id": self._battle_id,
            "last_sequence": self._last_sequence,
            "stable_command_frames": self._command_run,
            "boundary_latched": self._latched,
            "boundary_count": self._boundary_count,
            "boundary_verified": False,
            **safety_metadata()
        }


class DiagnosticMessageObserver:

    def __init__(
        self,
        battle_id,
        stable_frames=2,
        max_records=1024
    ):

        self._battle_id = battle_id

        self._boundary = MessageBoundaryDetector(
            battle_id,
            stable_frames
        )

        self._timeline = MessageEventTimeline(
            battle_id,
            max_records
        )

        self._recognizer = ActorMoveMessageRecognizer()

    def append_observation(
        self,
        sequence,
        state,
        recognition,
        *,
        continuity_confirmed=False
    ):

        frame = {
            "battle_id": self._battle_id,
            "sequence": sequence,
            "continuity_confirmed": continuity_confirmed,
            "boundary_observed": False,
            "state": state,
            "recognition": recognition
        }

        boundary = self._boundary.append(frame)

        timeline_frame = {
            **frame,
            "boundary_observed": boundary[
                "boundary_observed"
            ]
        }

        event = self._timeline.append(timeline_frame)

        return {
            "schema_version": 1,
            "boundary": deepcopy(boundary),
            "message_event": deepcopy(event),
            "boundary_verified": False,
            **safety_metadata()
        }

    def observe_image(
        self,
        sequence,
        image,
        *,
        continuity_confirmed=False
    ):

        if image.size != (1000, 800):
            raise ValueError("Invalid image size")

        state = read_battle_state(image)

        recognition = self._recognizer.recognize(
            image
        )

        return self.append_observation(
            sequence,
            state,
            recognition,
            continuity_confirmed=continuity_confirmed
        )

    def snapshot(self):

        return {
            "schema_version": 1,
            "boundary": self._boundary.snapshot(),
            "timeline": self._timeline.snapshot(),
            "boundary_verified": False,
            **safety_metadata()
        }