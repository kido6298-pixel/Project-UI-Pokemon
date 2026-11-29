"""Read-only diagnostic event bridge.

No verified damage, formal evidence, posterior update or
execution authority is produced by this module.
"""

from copy import deepcopy

from dolphin_adapter.observation_envelope import (
    validate_observation_envelope,
    valid_text,
    safety_metadata,
)

from dolphin_adapter.observation_session import (
    enemy_identity,
)

from dolphin_adapter.message_boundary_recognition import (
    DiagnosticMessageObserver,
)

from dolphin_adapter.hidden_hp_interval import (
    analyze_hidden_hp_interval,
    MAX_INTERVAL_FRAMES,
)

from dolphin_adapter.hp_observation_timeline import (
    compare_hp_observations,
)


def make_hp_record(observation):
    capture = observation["capture"]
    enemy = observation["enemy"]
    bounds = enemy["current_hp_range"]

    return {
        "battle_id": capture["battle_id"],
        "subject_id": enemy["subject_id"],
        "species": enemy["species"],
        "appearance_id": enemy["appearance_id"],
        "sequence": capture["sequence"],
        "continuity_confirmed":
            capture["continuity_confirmed"],
        "observation": {
            "quality": (
                "contiguous"
                if bounds is not None
                else "unavailable"
            ),
            "diagnostic_percent_range": deepcopy(bounds),
        },
    }


class ObservationEventBridge:

    def __init__(
        self,
        battle_id,
        stream_id,
        *,
        max_frames=MAX_INTERVAL_FRAMES,
    ):
        if not valid_text(battle_id):
            raise ValueError("Invalid battle ID")

        if not valid_text(stream_id):
            raise ValueError("Invalid stream ID")

        if (
            type(max_frames) is not int
            or not 3 <= max_frames <= MAX_INTERVAL_FRAMES
        ):
            raise ValueError("Invalid interval capacity")

        self._battle_id = battle_id
        self._stream_id = stream_id
        self._max_frames = max_frames

        self._observer = DiagnosticMessageObserver(
            battle_id,
            stable_frames=2,
            max_records=max_frames,
        )

        self._last_sequence = None
        self._last_identity = None
        self._last_hp = None
        self._window = []
        self._total_records = 0
        self._association_count = 0
        self._overflow_count = 0

    def append(self, observation):
        validate_observation_envelope(observation)

        capture = observation["capture"]
        enemy = observation["enemy"]
        message = observation["message"]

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

        identity = enemy_identity(observation)

        adjacent = (
            self._last_sequence is not None
            and sequence == self._last_sequence + 1
        )

        screen = observation["screen"]

        message_present = (
            message["actor_candidate"] is not None
            or message["move_candidate"] is not None
        )

        conflict = (
            message_present
            and (
                screen != "unknown"
                or not message["message_candidate"]
            )
        )

        supported = screen in (
            "battle_command",
            "battle_move",
            "unknown",
        )

        linked = (
            adjacent
            and capture["continuity_confirmed"]
            and identity is not None
            and identity == self._last_identity
            and supported
            and not conflict
        )

        reasons = []

        if not linked:
            reasons.append("continuity_or_identity_held")

        if conflict:
            reasons.append("screen_or_message_conflict")

        if not supported:
            reasons.append("unsupported_screen")

        # The observer receives only recognition from the
        # same envelope. It never reads a second image.
        event_result = self._observer.append_observation(
            sequence,
            {"screen": screen},
            deepcopy(message),
            continuity_confirmed=linked,
        )

        event = event_result["message_event"]

        window = (
            deepcopy(self._window)
            if linked
            else []
        )

        transition = None
        association = None
        current_hp = None
        overflow = False

        if identity is not None and supported and not conflict:

            hp_record = make_hp_record(observation)

            hp_record["continuity_confirmed"] = linked

            frame = {
                "stream_id": self._stream_id,
                "target_side": "enemy",
                "screen": screen,
                "message_candidate":
                    message["message_candidate"],
                "hp_record": hp_record,
                "message_record": deepcopy(event),
            }

            available = (
                enemy["current_hp_range"] is not None
            )

            if available:
                current_hp = deepcopy(hp_record)

                if linked and self._last_hp is not None:
                    transition = compare_hp_observations(
                        self._last_hp,
                        hp_record,
                    )

                if window:
                    window.append(frame)

                    if 3 <= len(window) <= self._max_frames:
                        association = analyze_hidden_hp_interval(
                            window,
                            target_side="enemy",
                            shared_sequence_confirmed=True,
                        )
                    elif len(window) > self._max_frames:
                        overflow = True

                # Only a linked, available observation may
                # start a diagnostic hidden interval.
                window = [frame] if linked else []

            elif window:
                window.append(frame)

                if len(window) >= self._max_frames:
                    window = []
                    overflow = True

        else:
            window = []

        if overflow:
            reasons.append("interval_capacity_exceeded")

        result = {
            "schema_version": 1,
            "battle_id": self._battle_id,
            "stream_id": self._stream_id,
            "sequence": sequence,
            "image_sha256": capture["image_sha256"],
            "session_linked": linked,
            "identity_candidate": (
                list(identity) if identity is not None else None
            ),
            "boundary": event_result["boundary"],
            "message_event": event,
            "hp_transition": transition,
            "hidden_interval": association,
            "interval_overflow": overflow,
            "interval_frame_count": len(window),
            "reasons": reasons,
            **safety_metadata(),
        }

        self._last_sequence = sequence

        self._last_identity = (
            identity
            if supported and not conflict
            else None
        )

        self._last_hp = current_hp
        self._window = deepcopy(window)
        self._total_records += 1

        if overflow:
            self._overflow_count += 1

        if (
            association is not None
            and association["association_candidate"]
        ):
            self._association_count += 1

        return deepcopy(result)

    def snapshot(self):
        return deepcopy({
            "schema_version": 1,
            "battle_id": self._battle_id,
            "stream_id": self._stream_id,
            "last_sequence": self._last_sequence,
            "total_records": self._total_records,
            "association_count": self._association_count,
            "overflow_count": self._overflow_count,
            "interval_frame_count": len(self._window),
            "max_frames": self._max_frames,
            "message_observer": self._observer.snapshot(),
            **safety_metadata(),
        })
