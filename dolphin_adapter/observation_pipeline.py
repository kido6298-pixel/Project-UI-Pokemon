"""Single-frame read-only diagnostic observation pipeline."""

from hashlib import sha256
from PIL import Image

from dolphin_adapter.battle_state import read_battle_state
from dolphin_adapter.hp_observation import observe_enemy_hp
from dolphin_adapter.hp_visibility_gate import gate_hp_observation
from dolphin_adapter.actor_message_recognition import (
    ActorMoveMessageRecognizer,
)
from dolphin_adapter.observation_envelope import (
    create_observation_envelope,
    validate_observation_envelope,
    valid_text,
    valid_integer,
    SUPPORTED_HP_SCREENS,
)


def image_fingerprint(image):
    if not isinstance(image, Image.Image):
        raise ValueError("Invalid image")

    if image.size != (1000, 800):
        raise ValueError("Invalid image size")

    rgb = image.convert("RGB")

    digest = sha256()
    digest.update(b"RGB:1000x800:")
    digest.update(rgb.tobytes())

    return digest.hexdigest()


class ObservationPipeline:

    def __init__(self):
        self._recognizer = ActorMoveMessageRecognizer()

    def observe_image(
        self,
        image,
        *,
        battle_id,
        stream_id,
        sequence,
        enemy_subject_id=None,
        enemy_appearance_id=None,
        expected_enemy_species=None,
    ):
        if not valid_text(battle_id):
            raise ValueError("Invalid battle ID")

        if not valid_text(stream_id):
            raise ValueError("Invalid stream ID")

        if not valid_integer(sequence):
            raise ValueError("Invalid sequence")

        identity = (
            enemy_subject_id,
            enemy_appearance_id,
            expected_enemy_species,
        )

        supplied = any(value is not None for value in identity)

        if supplied:
            if not (
                valid_text(enemy_subject_id)
                and valid_integer(enemy_appearance_id)
                and valid_text(expected_enemy_species)
            ):
                raise ValueError("Incomplete supplied identity")

        if not isinstance(image, Image.Image):
            raise ValueError("Invalid image")

        if image.size != (1000, 800):
            raise ValueError("Invalid image size")

        frame = image.convert("RGB").copy()
        fingerprint = image_fingerprint(frame)

        state = read_battle_state(frame)
        recognition = self._recognizer.recognize(frame)
        hp = observe_enemy_hp(frame)

        screen = state["screen"]

        actor = recognition["actor_candidate"]
        move = recognition["move_candidate"]

        message_present = (
            actor is not None or move is not None
        )

        gate = gate_hp_observation(
            screen,
            hp,
            message_candidate=message_present,
        )

        own = state.get("own") or {}
        enemy = state.get("enemy") or {}

        own_species = own.get("species")
        enemy_species = enemy.get("species")

        own_current = None
        own_maximum = None
        enemy_range = None

        subject_id = None
        appearance_id = None

        hp_screen_allowed = (
            screen in SUPPORTED_HP_SCREENS
            and not message_present
        )

        if hp_screen_allowed:
            current = own.get("current_hp")
            maximum = own.get("max_hp")

            if (
                own.get("hp_valid") is True
                and valid_text(own_species)
                and valid_integer(current)
                and valid_integer(maximum)
                and 1 <= maximum <= 714
                and current <= maximum
            ):
                own_current = current
                own_maximum = maximum

            if (
                supplied
                and enemy_species == expected_enemy_species
            ):
                subject_id = enemy_subject_id
                appearance_id = enemy_appearance_id

                if gate["observation_available"] is True:
                    enemy_range = gate[
                        "diagnostic_percent_range"
                    ]

        envelope = create_observation_envelope(
            battle_id=battle_id,
            stream_id=stream_id,
            sequence=sequence,
            image_sha256=fingerprint,
            screen=screen,
            continuity_confirmed=False,
            own_species=own_species,
            own_current_hp=own_current,
            own_max_hp=own_maximum,
            enemy_species=enemy_species,
            enemy_subject_id=subject_id,
            enemy_appearance_id=appearance_id,
            enemy_current_hp_range=enemy_range,
            actor_candidate=actor,
            move_candidate=move,
        )

        if image_fingerprint(frame) != fingerprint:
            raise ValueError("Recognition modified frame")

        validate_observation_envelope(envelope)

        return envelope
