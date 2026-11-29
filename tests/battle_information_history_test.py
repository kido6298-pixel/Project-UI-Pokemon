import unittest

from battle_information.schema import (
    BattleEvent,
    EventType,
    Provenance,
    Source,
    Certainty,
)

from battle_information.reducer import (
    replay,
    reduce_event,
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


class HistoryTests(unittest.TestCase):

    def event(
        self, sequence, kind, payload=None,
        actor=None, target=None,
        provenance=OBSERVED
    ):
        return BattleEvent(
            f"event-{sequence:03}",
            "battle-001",
            sequence,
            kind,
            TIME,
            provenance,
            actor_id=actor,
            target_id=target,
            payload=payload or {},
        )

    def base_events(self):
        return [
            self.event(
                1, EventType.BATTLE_STARTED
            ),
            self.event(
                2, EventType.POKEMON_OBSERVED,
                {"side": "OWN", "species": "Tyranitar"},
                target="own-001"
            ),
            self.event(
                3, EventType.POKEMON_OBSERVED,
                {"side": "ENEMY", "species": "Bronzong"},
                target="enemy-001"
            ),
            self.event(
                4, EventType.POKEMON_OBSERVED,
                {"side": "ENEMY", "species": "Garchomp"},
                target="enemy-002"
            ),
            self.event(
                5, EventType.ENTER_FIELD,
                target="own-001"
            ),
            self.event(
                6, EventType.ENTER_FIELD,
                target="enemy-001"
            ),
        ]

    def base_state(self):
        return replay(
            "battle-001", self.base_events()
        )

    def action(self, sequence, kind, verification=None):
        return self.event(
            sequence, kind,
            {
                "decision_id": "decision-001",
                "action": "move 2",
                "verification": verification or {},
            },
            actor="own-001"
        )

    def action_events(self):
        return [
            self.action(
                7, EventType.ACTION_SELECTED
            ),
            self.action(
                8, EventType.ACTION_SUBMITTED,
                {"input_submitted": True}
            ),
            self.action(
                9, EventType.ACTION_RECONCILED,
                {
                    "input_submitted": True,
                    "move_executed": False,
                    "pp_consumption_verified": None,
                }
            ),
        ]

    def hp_event(self, sequence):
        return self.event(
            sequence, EventType.HP_OBSERVED,
            {"kind": "PERCENT", "percent": 31.72},
            target="enemy-001"
        )

    def test_initial_appearance(self):
        state = self.base_state()
        self.assertEqual(
            state.active["OWN"]["value"], "own-001"
        )
        self.assertEqual(
            state.active["ENEMY"]["value"], "enemy-001"
        )

    def test_duplicate_active_rejected(self):
        with self.assertRaises(ValueError):
            reduce_event(
                self.base_state(),
                self.event(
                    7, EventType.ENTER_FIELD,
                    target="enemy-002"
                )
            )

    def test_field_history(self):
        self.assertEqual(
            len(self.base_state().field_history), 2
        )

    def test_hp_fresh_after_observation(self):
        state = reduce_event(
            self.base_state(), self.hp_event(7)
        )

        self.assertTrue(
            state.pokemon["enemy-001"]["hp_fresh"]
        )

    def test_switch_preserves_stale_hp(self):
        events = self.base_events() + [
            self.hp_event(7),
            self.event(
                8, EventType.SWITCH,
                actor="enemy-001",
                target="enemy-002"
            ),
        ]

        state = replay("battle-001", events)
        member = state.pokemon["enemy-001"]

        self.assertFalse(member["hp_fresh"])
        self.assertEqual(
            member["hp"]["value"]["percent"], 31.72
        )

    def test_return_does_not_refresh_hp(self):
        events = self.base_events() + [
            self.hp_event(7),
            self.event(
                8, EventType.SWITCH,
                actor="enemy-001",
                target="enemy-002"
            ),
            self.event(
                9, EventType.SWITCH,
                actor="enemy-002",
                target="enemy-001"
            ),
        ]

        state = replay("battle-001", events)

        self.assertFalse(
            state.pokemon["enemy-001"]["hp_fresh"]
        )

    def test_action_lifecycle(self):
        state = replay(
            "battle-001",
            self.base_events() + self.action_events()
        )

        record = state.actions["decision-001"]

        self.assertEqual(
            record["stage"], "ACTION_RECONCILED"
        )
        self.assertEqual(len(record["history"]), 3)

    def test_reconciled_does_not_add_move(self):
        state = replay(
            "battle-001",
            self.base_events() + self.action_events()
        )

        self.assertEqual(len(state.move_history), 0)
        self.assertEqual(
            len(state.pokemon["own-001"]["known_moves"]), 0
        )

    def test_submission_without_selection_rejected(self):
        with self.assertRaises(ValueError):
            reduce_event(
                self.base_state(),
                self.action(
                    7, EventType.ACTION_SUBMITTED,
                    {"input_submitted": True}
                )
            )

    def test_executed_move(self):
        state = reduce_event(
            self.base_state(),
            self.event(
                7, EventType.MOVE_EXECUTED,
                {"move": "Gyro Ball", "executed": True},
                actor="enemy-001",
                target="own-001"
            )
        )

        self.assertIn(
            "Gyro Ball",
            state.pokemon["enemy-001"]["known_moves"]
        )
        self.assertEqual(len(state.move_history), 1)

    def test_unexecuted_move_not_learned(self):
        state = reduce_event(
            self.base_state(),
            self.event(
                7, EventType.MOVE_EXECUTED,
                {"move": "Crunch", "executed": False},
                actor="own-001"
            )
        )

        self.assertNotIn(
            "Crunch",
            state.pokemon["own-001"]["known_moves"]
        )

    def test_move_invalidates_hp_freshness(self):
        state = replay(
            "battle-001",
            self.base_events() + [
                self.hp_event(7),
                self.event(
                    8, EventType.MOVE_EXECUTED,
                    {"move": "Gyro Ball", "executed": True},
                    actor="enemy-001",
                    target="own-001"
                )
            ]
        )

        self.assertFalse(
            state.pokemon["enemy-001"]["hp_fresh"]
        )

    def test_item_activation_history(self):
        state = reduce_event(
            self.base_state(),
            self.event(
                7, EventType.ITEM_ACTIVATED,
                {"item": "Quick Claw"},
                target="enemy-001",
                provenance=CONFIRMED
            )
        )

        self.assertEqual(
            len(state.item_activation_history), 1
        )
        self.assertEqual(
            state.pokemon["enemy-001"]["item"]["value"],
            "Quick Claw"
        )

    def test_history_replay_deterministic(self):
        events = self.base_events() + self.action_events()

        self.assertEqual(
            content_hash(replay("battle-001", events)),
            content_hash(replay("battle-001", events))
        )

    def test_history_immutable(self):
        state = replay(
            "battle-001",
            self.base_events() + self.action_events()
        )

        with self.assertRaises(TypeError):
            state.actions["decision-001"]["stage"] = "changed"


if __name__ == "__main__":
    unittest.main()
