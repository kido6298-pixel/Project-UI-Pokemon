import unittest

from battle_information.schema import (
    BattleEvent,
    EventType,
    Provenance,
    Source,
    Certainty,
)

from battle_information.reducer import (
    create_state,
    reduce_event,
)

from battle_information.serialization import content_hash


class ActiveObservationTests(unittest.TestCase):

    def setUp(self):
        self.state = create_state("active-test")

        self.apply(EventType.BATTLE_STARTED)

        for pokemon_id, side, species in (
            ("enemy-1", "ENEMY", "Garchomp"),
            ("enemy-2", "ENEMY", "Tyranitar"),
            ("own-1", "OWN", "Garchomp"),
        ):
            self.apply(
                EventType.POKEMON_OBSERVED,
                target=pokemon_id,
                payload={
                    "side": side,
                    "species": species,
                },
            )

    def event(
        self, kind, target=None, payload=None,
        actor=None, certainty=Certainty.OBSERVED
    ):
        sequence = self.state.last_sequence + 1

        return BattleEvent(
            event_id=f"event-{sequence}",
            battle_id=self.state.battle_id,
            sequence=sequence,
            event_type=kind,
            occurred_at="2026-11-29T00:00:00+00:00",
            provenance=Provenance(
                Source.DOLPHIN,
                certainty,
                ("test-evidence",),
            ),
            target_id=target,
            actor_id=actor,
            payload=payload or {},
        )

    def apply(self, kind, **kwargs):
        event = self.event(kind, **kwargs)
        self.state = reduce_event(self.state, event)
        return event

    def observe(self, target):
        return self.apply(
            EventType.ACTIVE_POKEMON_OBSERVED,
            target=target,
        )

    def hp(self, target):
        self.apply(
            EventType.HP_OBSERVED,
            target=target,
            payload={
                "kind": "PERCENT",
                "percent": 53.74,
            },
        )

    def test_initial_active_observation(self):
        self.observe("enemy-1")

        self.assertEqual(
            self.state.active["ENEMY"]["value"],
            "enemy-1",
        )

    def test_change_without_confirming_faint(self):
        self.observe("enemy-1")
        self.observe("enemy-2")

        self.assertIsNone(
            self.state.pokemon["enemy-1"]["fainted"]
        )

        self.assertEqual(
            self.state.active["ENEMY"]["value"],
            "enemy-2",
        )

    def test_change_does_not_create_switch(self):
        self.observe("enemy-1")
        self.observe("enemy-2")

        value = self.state.field_history[-1]["value"]

        self.assertEqual(
            value["type"],
            "ACTIVE_POKEMON_OBSERVED",
        )

        self.assertIsNone(value["change_reason"])

    def test_previous_hp_preserved_but_stale(self):
        self.observe("enemy-1")
        self.hp("enemy-1")
        self.observe("enemy-2")

        member = self.state.pokemon["enemy-1"]

        self.assertEqual(
            member["hp"]["value"]["percent"],
            53.74,
        )

        self.assertFalse(member["hp_fresh"])

    def test_same_active_keeps_freshness(self):
        self.observe("enemy-1")
        self.hp("enemy-1")
        self.observe("enemy-1")

        self.assertTrue(
            self.state.pokemon["enemy-1"]["hp_fresh"]
        )

    def test_reappearance_does_not_refresh_old_hp(self):
        self.observe("enemy-1")
        self.hp("enemy-1")
        self.observe("enemy-2")
        self.observe("enemy-1")

        self.assertFalse(
            self.state.pokemon["enemy-1"]["hp_fresh"]
        )

    def test_sides_are_independent(self):
        self.observe("own-1")
        self.observe("enemy-1")
        self.observe("enemy-2")

        self.assertEqual(
            self.state.active["OWN"]["value"],
            "own-1",
        )

    def test_unknown_identity_rejected(self):
        with self.assertRaises(ValueError):
            self.observe("unknown")

    def test_fainted_identity_rejected(self):
        self.apply(
            EventType.FAINT,
            target="enemy-1",
            certainty=Certainty.CONFIRMED,
        )

        with self.assertRaises(ValueError):
            self.observe("enemy-1")

    def test_inferred_observation_rejected(self):
        with self.assertRaises(ValueError):
            self.apply(
                EventType.ACTIVE_POKEMON_OBSERVED,
                target="enemy-1",
                certainty=Certainty.INFERRED,
            )

    def test_switch_actor_rejected(self):
        with self.assertRaises(ValueError):
            self.apply(
                EventType.ACTIVE_POKEMON_OBSERVED,
                target="enemy-2",
                actor="enemy-1",
            )

    def test_duplicate_is_idempotent(self):
        event = self.observe("enemy-1")
        before = content_hash(self.state)

        self.state = reduce_event(self.state, event)

        self.assertEqual(
            content_hash(self.state), before
        )


if __name__ == "__main__":
    unittest.main()
