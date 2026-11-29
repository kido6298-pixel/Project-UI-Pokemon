import unittest

from battle_information.schema import (
    BattleEvent,
    BattleStatus,
    Outcome,
    Certainty,
    EventType,
    Provenance,
    Source,
)

from battle_information.reducer import (
    create_state,
    reduce_event,
    replay,
)

from battle_information.serialization import content_hash


TIME = "2026-11-29T09:00:00+09:00"

OBSERVED = Provenance(
    Source.DOLPHIN,
    Certainty.OBSERVED,
    ("frame-001",)
)

CONFIRMED = Provenance(
    Source.MANUAL,
    Certainty.CONFIRMED,
    ("manual-001",)
)


class ReducerTests(unittest.TestCase):

    def event(
        self, sequence, kind, payload=None,
        actor=None, target=None,
        provenance=OBSERVED,
        turn=None, event_id=None,
        battle_id="battle-001",
    ):
        return BattleEvent(
            event_id or f"event-{sequence:03}",
            battle_id,
            sequence,
            kind,
            TIME,
            provenance,
            turn=turn,
            actor_id=actor,
            target_id=target,
            payload=payload or {},
        )

    def start(self):
        return self.event(
            1, EventType.BATTLE_STARTED
        )

    def register(self, sequence, pokemon_id, side, species):
        return self.event(
            sequence,
            EventType.POKEMON_OBSERVED,
            {"side": side, "species": species},
            target=pokemon_id,
        )

    def base_events(self):
        return [
            self.start(),
            self.register(
                2, "own-001", "OWN", "Tyranitar"
            ),
            self.register(
                3, "enemy-001", "ENEMY", "Bronzong"
            ),
        ]

    def base_state(self):
        return replay(
            "battle-001", self.base_events()
        )

    def test_initial_state(self):
        state = create_state("battle-001")
        self.assertEqual(
            state.status, BattleStatus.CREATED
        )
        self.assertEqual(state.last_sequence, 0)

    def test_start(self):
        state = reduce_event(
            create_state("battle-001"),
            self.start()
        )
        self.assertEqual(
            state.status, BattleStatus.ACTIVE
        )

    def test_registration(self):
        state = self.base_state()
        self.assertEqual(len(state.pokemon), 2)

    def test_exact_own_hp(self):
        state = reduce_event(
            self.base_state(),
            self.event(
                4, EventType.HP_OBSERVED,
                {
                    "kind": "EXACT",
                    "current": 46,
                    "maximum": 207,
                },
                target="own-001"
            )
        )

        self.assertEqual(
            state.pokemon["own-001"]["hp"]["value"]["current"],
            46
        )

    def test_fractional_enemy_hp(self):
        state = reduce_event(
            self.base_state(),
            self.event(
                4, EventType.HP_OBSERVED,
                {"kind": "PERCENT", "percent": 31.72},
                target="enemy-001"
            )
        )

        self.assertEqual(
            state.pokemon["enemy-001"]["hp"]["value"]["percent"],
            31.72
        )

    def test_enemy_exact_hp_rejected(self):
        with self.assertRaises(ValueError):
            reduce_event(
                self.base_state(),
                self.event(
                    4, EventType.HP_OBSERVED,
                    {
                        "kind": "EXACT",
                        "current": 50,
                        "maximum": 150,
                    },
                    target="enemy-001"
                )
            )

    def test_pp(self):
        state = reduce_event(
            self.base_state(),
            self.event(
                4, EventType.PP_OBSERVED,
                {
                    "move": "Crunch",
                    "current": 23,
                    "maximum": 24,
                },
                target="own-001"
            )
        )

        self.assertEqual(
            state.pokemon["own-001"]["pp"]["Crunch"]
            ["value"]["current"],
            23
        )

    def test_status(self):
        state = reduce_event(
            self.base_state(),
            self.event(
                4, EventType.STATUS_OBSERVED,
                {"status": "brn"},
                target="enemy-001"
            )
        )

        self.assertEqual(
            state.pokemon["enemy-001"]["status"]["value"],
            "brn"
        )

    def test_item(self):
        state = reduce_event(
            self.base_state(),
            self.event(
                4, EventType.ITEM_ACTIVATED,
                {"item": "Quick Claw"},
                target="enemy-001",
                provenance=CONFIRMED
            )
        )

        self.assertEqual(
            state.pokemon["enemy-001"]["item"]["value"],
            "Quick Claw"
        )

    def test_faint(self):
        state = reduce_event(
            self.base_state(),
            self.event(
                4, EventType.FAINT,
                target="own-001",
                provenance=CONFIRMED
            )
        )

        self.assertTrue(
            state.pokemon["own-001"]["fainted"]["value"]
        )

    def test_switch_preserves_previous_member(self):
        events = self.base_events()

        events.extend([
            self.event(
                4, EventType.HP_OBSERVED,
                {"kind": "PERCENT", "percent": 31.72},
                target="enemy-001"
            ),
            self.register(
                5, "enemy-002", "ENEMY", "Garchomp"
            ),
            self.event(
                6, EventType.SWITCH,
                actor="enemy-001",
                target="enemy-002"
            ),
            self.event(
                7, EventType.SWITCH,
                actor="enemy-002",
                target="enemy-001"
            ),
        ])

        state = replay("battle-001", events)

        self.assertEqual(
            state.active["ENEMY"]["value"],
            "enemy-001"
        )

        self.assertEqual(
            state.pokemon["enemy-001"]["hp"]["value"]["percent"],
            31.72
        )

    def test_duplicate_is_noop(self):
        state = self.base_state()

        result = reduce_event(
            state, self.base_events()[-1]
        )

        self.assertIs(result, state)

    def test_conflicting_duplicate_rejected(self):
        with self.assertRaises(ValueError):
            reduce_event(
                self.base_state(),
                self.register(
                    3, "enemy-001", "ENEMY", "Garchomp"
                )
            )

    def test_sequence_gap_rejected(self):
        with self.assertRaises(ValueError):
            reduce_event(
                self.base_state(),
                self.register(
                    5, "enemy-002", "ENEMY", "Garchomp"
                )
            )

    def test_battle_id_mismatch(self):
        with self.assertRaises(ValueError):
            reduce_event(
                self.base_state(),
                self.event(
                    4, EventType.BATTLE_ENDED,
                    {"outcome": "LOSS"},
                    provenance=CONFIRMED,
                    battle_id="different-battle"
                )
            )

    def test_finish(self):
        state = reduce_event(
            self.base_state(),
            self.event(
                4, EventType.BATTLE_ENDED,
                {"outcome": "LOSS"},
                provenance=CONFIRMED
            )
        )

        self.assertEqual(
            state.status, BattleStatus.FINISHED
        )
        self.assertEqual(state.outcome, Outcome.LOSS)

    def test_finished_battle_rejects_new_events(self):
        state = reduce_event(
            self.base_state(),
            self.event(
                4, EventType.BATTLE_ENDED,
                {"outcome": "LOSS"},
                provenance=CONFIRMED
            )
        )

        with self.assertRaises(ValueError):
            reduce_event(
                state,
                self.register(
                    5, "enemy-002", "ENEMY", "Garchomp"
                )
            )

    def test_previous_state_unchanged(self):
        state = self.base_state()
        before = content_hash(state)

        reduce_event(
            state,
            self.event(
                4, EventType.STATUS_OBSERVED,
                {"status": "brn"},
                target="enemy-001"
            )
        )

        self.assertEqual(content_hash(state), before)
        self.assertIsNone(
            state.pokemon["enemy-001"]["status"]
        )

    def test_replay_deterministic(self):
        events = self.base_events()

        first = replay("battle-001", events)
        second = replay("battle-001", events)

        self.assertEqual(
            content_hash(first),
            content_hash(second)
        )

    def test_state_immutable(self):
        state = self.base_state()

        with self.assertRaises(TypeError):
            state.pokemon["enemy-001"]["species"] = "Garchomp"

    def test_identity_conflict(self):
        with self.assertRaises(ValueError):
            reduce_event(
                self.base_state(),
                self.register(
                    4, "enemy-001", "ENEMY", "Garchomp"
                )
            )

    def test_inference_cannot_replace_observation(self):
        with self.assertRaises(ValueError):
            reduce_event(
                self.base_state(),
                self.event(
                    4, EventType.HP_OBSERVED,
                    {"kind": "PERCENT", "percent": 50},
                    target="enemy-001",
                    provenance=Provenance(
                        Source.INFERENCE,
                        Certainty.INFERRED
                    )
                )
            )

    def test_turn_backwards_rejected(self):
        state = reduce_event(
            self.base_state(),
            self.event(
                4, EventType.STATUS_OBSERVED,
                {"status": "brn"},
                target="enemy-001",
                turn=5
            )
        )

        with self.assertRaises(ValueError):
            reduce_event(
                state,
                self.event(
                    5, EventType.STATUS_OBSERVED,
                    {"status": "brn"},
                    target="enemy-001",
                    turn=4
                )
            )


if __name__ == "__main__":
    unittest.main()
