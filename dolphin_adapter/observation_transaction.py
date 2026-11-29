"""Transactional diagnostic observation processing.

This module protects in-memory state only.
It does not authorize inference or controller execution.
"""

from copy import deepcopy
from threading import RLock

from dolphin_adapter.observation_envelope import (
    validate_observation_envelope,
    valid_integer,
    safety_metadata,
)

from dolphin_adapter.observation_event_bridge import (
    ObservationEventBridge,
)

from dolphin_adapter.observation_identity_tracker import (
    ObservationIdentityTracker,
)


def checkpoint(component):
    return deepcopy(vars(component))


def restore(component, saved):
    vars(component).clear()
    vars(component).update(saved)


class TransactionalObservationEventBridge:

    def __init__(self, battle_id, stream_id, **options):
        self._bridge = ObservationEventBridge(
            battle_id, stream_id, **options
        )
        self._lock = RLock()

    def append(self, observation):
        validate_observation_envelope(observation)

        with self._lock:
            saved = checkpoint(self._bridge)

            try:
                return self._bridge.append(observation)

            except BaseException:
                restore(self._bridge, saved)
                raise

    def snapshot(self):
        with self._lock:
            return self._bridge.snapshot()


class TransactionalObservationProcessor:

    def __init__(
        self,
        battle_id,
        stream_id,
        *,
        max_records=120,
        max_reference_age=120,
        max_hidden_frames=120,
        max_interval_frames=120,
    ):
        self._battle_id = battle_id
        self._stream_id = stream_id

        self._tracker = ObservationIdentityTracker(
            battle_id,
            stream_id,
            max_records=max_records,
            max_reference_age=max_reference_age,
            max_hidden_frames=max_hidden_frames,
        )

        self._bridge = ObservationEventBridge(
            battle_id,
            stream_id,
            max_frames=max_interval_frames,
        )

        self._lock = RLock()

    def observe_image(
        self,
        image,
        *,
        sequence,
        continuity_confirmed=False,
    ):
        if not valid_integer(sequence):
            raise ValueError("Invalid sequence")

        if type(continuity_confirmed) is not bool:
            raise ValueError("Invalid continuity flag")

        with self._lock:

            tracker_saved = checkpoint(self._tracker)
            bridge_saved = checkpoint(self._bridge)

            try:
                tracked = self._tracker.observe_image(
                    image,
                    sequence=sequence,
                    continuity_confirmed=continuity_confirmed,
                )

                observation = tracked[
                    "session_record"
                ]["observation"]

                validate_observation_envelope(observation)

                event = self._bridge.append(observation)

                capture = observation["capture"]

                if (
                    event["sequence"] != capture["sequence"]
                    or event["battle_id"] != capture["battle_id"]
                    or event["stream_id"] != capture["stream_id"]
                    or event["image_sha256"]
                        != capture["image_sha256"]
                ):
                    raise ValueError("Observation binding mismatch")

                result = {
                    "schema_version": 1,
                    "battle_id": self._battle_id,
                    "stream_id": self._stream_id,
                    "sequence": sequence,
                    "image_sha256": capture["image_sha256"],
                    "observation": deepcopy(observation),
                    "identity": deepcopy(tracked),
                    "event": deepcopy(event),
                    **safety_metadata(),
                }

                return result

            except BaseException:
                restore(self._tracker, tracker_saved)
                restore(self._bridge, bridge_saved)
                raise

    def snapshot(self):
        with self._lock:
            return {
                "schema_version": 1,
                "battle_id": self._battle_id,
                "stream_id": self._stream_id,
                "identity_tracker": self._tracker.snapshot(),
                "event_bridge": self._bridge.snapshot(),
                **safety_metadata(),
            }
