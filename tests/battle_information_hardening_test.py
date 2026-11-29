import unittest

from battle_information.schema import (
    BattleEvent,
    Certainty,
    EventType,
    PokemonIdentity,
    PPObservation,
    Provenance,
    Side,
    Source,
)

from battle_information.records import ObservationRecord
from battle_information.events import (
    validate_event,
    validate_event_context,
)
from battle_information.serialization import content_hash


TIME = "2026-11-29T09:00:00+09:00"

OBSERVED = Provenance(
    Source.DOLPHIN,
    Certainty.OBSERVED,
    ("frame-001",)
)


class HardeningTests(unittest.TestCase):

    def event(self, kind, payload, actor=None, target=None):
        return BattleEvent(
            "event-001", "battle-001", 1,
            kind, TIME, OBSERVED,
            actor_id=actor,
            target_id=target,
            payload=payload,
        )

    def test_original_payload_mutation(self):
        payload = {"nested": {"values": [1, 2]}}

        event = self.event(
            EventType.BATTLE_STARTED, payload
        )

        before = content_hash(event)

        payload["nested"]["values"].append(3)

        self.assertEqual(content_hash(event), before)

    def test_direct_payload_mutation(self):
        event = self.event(
            EventType.BATTLE_STARTED, {}
        )

        with self.assertRaises(TypeError):
            event.payload["changed"] = True

    def test_nested_payload_mutation(self):
        event = self.event(
            EventType.BATTLE_STARTED,
            {"nested": {"value": 1}}
        )

        with self.assertRaises(TypeError):
            event.payload["nested"]["value"] = 2

    def test_observation_immutable(self):
        payload = {"percent": 31.72}

        observation = ObservationRecord(
            "obs-001", "battle-001", TIME,
            OBSERVED, "hp", payload
        )

        before = content_hash(observation)
        payload["percent"] = 50

        self.assertEqual(
            content_hash(observation), before
        )

    def test_missing_hp_kind(self):
        with self.assertRaises(ValueError):
            validate_event(self.event(
                EventType.HP_OBSERVED,
                {},
                target="enemy-001"
            ))

    def test_missing_outcome(self):
        with self.assertRaises(ValueError):
            validate_event(self.event(
                EventType.BATTLE_ENDED, {}
            ))

    def test_battle_started(self):
        validate_event(self.event(
            EventType.BATTLE_STARTED, {}
        ))

    def test_pokemon_registration(self):
        validate_event_context(
            self.event(
                EventType.POKEMON_OBSERVED,
                {"side": "ENEMY", "species": "Bronzong"},
                target="enemy-001"
            ),
            {}
        )

    def test_unknown_pp_with_value(self):
        with self.assertRaises(ValueError):
            PPObservation(
                "own-001", "Crunch",
                Provenance(
                    Source.DOLPHIN,
                    Certainty.UNKNOWN
                ),
                maximum=24
            )

    def test_exact_enemy_hp_rejected(self):
        identities = {
            "enemy-001": PokemonIdentity(
                "enemy-001", Side.ENEMY, "Bronzong"
            )
        }

        with self.assertRaises(ValueError):
            validate_event_context(
                self.event(
                    EventType.HP_OBSERVED,
                    {
                        "kind": "EXACT",
                        "current": 50,
                        "maximum": 150
                    },
                    target="enemy-001"
                ),
                identities
            )

    def test_exact_own_hp_allowed(self):
        identities = {
            "own-001": PokemonIdentity(
                "own-001", Side.OWN, "Tyranitar"
            )
        }

        validate_event_context(
            self.event(
                EventType.HP_OBSERVED,
                {
                    "kind": "EXACT",
                    "current": 46,
                    "maximum": 207
                },
                target="own-001"
            ),
            identities
        )

    def test_unknown_target_rejected(self):
        with self.assertRaises(ValueError):
            validate_event_context(
                self.event(
                    EventType.FAINT,
                    {},
                    target="enemy-001"
                ),
                {}
            )

    def test_cross_side_switch_rejected(self):
        identities = {
            "own-001": PokemonIdentity(
                "own-001", Side.OWN
            ),
            "enemy-001": PokemonIdentity(
                "enemy-001", Side.ENEMY
            )
        }

        with self.assertRaises(ValueError):
            validate_event_context(
                self.event(
                    EventType.SWITCH,
                    {},
                    actor="own-001",
                    target="enemy-001"
                ),
                identities
            )


if __name__ == "__main__":
    unittest.main()
