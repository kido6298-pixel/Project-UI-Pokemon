"""Conservative diagnostic identity tracking.

Identity labels identify observation episodes, not verified
Pokemon individuals or verified battle appearances.
"""

from copy import deepcopy

from dolphin_adapter.observation_envelope import (
    valid_text,
    valid_integer,
    validate_observation_envelope,
    safety_metadata,
    SUPPORTED_HP_SCREENS,
)
from dolphin_adapter.observation_pipeline import (
    ObservationPipeline,
)
from dolphin_adapter.observation_session import (
    ObservationSession,
)


class ObservationIdentityTracker:

    def __init__(
        self,
        battle_id,
        stream_id,
        *,
        max_records=120,
        max_reference_age=120,
        max_hidden_frames=120,
    ):
        if (
            type(max_hidden_frames) is not int
            or not 1 <= max_hidden_frames <= 4096
        ):
            raise ValueError("Invalid hidden frame limit")

        self._session = ObservationSession(
            battle_id,
            stream_id,
            max_records=max_records,
            max_reference_age=max_reference_age,
        )

        self._pipeline = ObservationPipeline()
        self._battle_id = battle_id
        self._stream_id = stream_id
        self._max_hidden_frames = max_hidden_frames

        self._last_sequence = None
        self._identity = None
        self._appearance_counter = 0
        self._hidden_count = 0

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

        if (
            self._last_sequence is not None
            and sequence <= self._last_sequence
        ):
            raise ValueError("Non-increasing sequence")

        args = {
            "battle_id": self._battle_id,
            "stream_id": self._stream_id,
            "sequence": sequence,
        }

        frame = self._pipeline.observe_image(
            image, **args
        )

        validate_observation_envelope(frame)

        adjacent = (
            self._last_sequence is not None
            and sequence == self._last_sequence + 1
        )

        linked = adjacent and continuity_confirmed

        previous = (
            deepcopy(self._identity)
            if linked
            else None
        )

        identity = None
        counter = self._appearance_counter
        hidden_count = 0

        screen = frame["screen"]
        species = frame["enemy"]["species"]
        message = frame["message"]

        message_present = (
            message["actor_candidate"] is not None
            or message["move_candidate"] is not None
        )

        visible = (
            screen in SUPPORTED_HP_SCREENS
            and not message_present
            and valid_text(species)
        )

        reasons = []

        if not linked:
            reasons.append("continuity_unconfirmed_or_gap")

        if visible:
            if (
                previous is not None
                and previous["species"] == species
            ):
                identity = previous
                reasons.append("same_species_episode_candidate")
            else:
                counter += 1

                if not valid_integer(counter):
                    raise ValueError("Identity counter overflow")

                identity = {
                    "species": species,
                    "subject_id": f"enemy-episode-{counter}",
                    "appearance_id": counter,
                }

                reasons.append("new_observation_episode")

            enriched = self._pipeline.observe_image(
                image,
                **args,
                enemy_subject_id=identity["subject_id"],
                enemy_appearance_id=identity["appearance_id"],
                expected_enemy_species=identity["species"],
            )

            # Repeated recognition must agree except for the
            # explicitly added identity and gated enemy HP.
            comparison = deepcopy(enriched)

            for key in (
                "subject_id",
                "appearance_id",
                "current_hp_range",
            ):
                comparison["enemy"][key] = None

            if comparison != frame:
                raise ValueError("Repeated recognition conflict")

            if (
                enriched["enemy"]["subject_id"]
                != identity["subject_id"]
                or enriched["enemy"]["appearance_id"]
                != identity["appearance_id"]
            ):
                raise ValueError("Identity enrichment failed")

            frame = enriched

        elif (
            screen == "unknown"
            and message["message_candidate"] is True
            and previous is not None
            and (
                species is None
                or species == previous["species"]
            )
            and self._hidden_count < self._max_hidden_frames
        ):
            identity = previous
            hidden_count = self._hidden_count + 1

            frame = deepcopy(frame)

            frame["enemy"]["species"] = identity["species"]
            frame["enemy"]["subject_id"] = identity["subject_id"]
            frame["enemy"]["appearance_id"] = identity["appearance_id"]

            reasons.append("diagnostic_identity_carried")

        else:
            reasons.append("identity_held_or_reset")

            if (
                screen == "unknown"
                and self._hidden_count >= self._max_hidden_frames
            ):
                reasons.append("hidden_frame_limit")

        validate_observation_envelope(frame)

        record = self._session.append(
            frame,
            continuity_confirmed=(
                linked
                and identity is not None
                and identity == previous
            ),
        )

        result = {
            "schema_version": 1,
            "session_record": record,
            "identity_candidate": deepcopy(identity),
            "identity_carried": hidden_count > 0,
            "species_recognized_this_frame": species,
            "hidden_frame_count": hidden_count,
            "appearance_counter": counter,
            "reasons": reasons,
            **safety_metadata(),
        }

        self._identity = deepcopy(identity)
        self._last_sequence = sequence
        self._appearance_counter = counter
        self._hidden_count = hidden_count

        return deepcopy(result)

    def snapshot(self):
        return deepcopy({
            "schema_version": 1,
            "battle_id": self._battle_id,
            "stream_id": self._stream_id,
            "last_sequence": self._last_sequence,
            "identity_candidate": self._identity,
            "appearance_counter": self._appearance_counter,
            "hidden_frame_count": self._hidden_count,
            "session": self._session.snapshot(),
            **safety_metadata(),
        })
