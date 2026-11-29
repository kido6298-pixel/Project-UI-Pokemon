import unittest

from dataclasses import replace

import battle_information_history_test as history

from battle_information.schema import (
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


class ConsistencyTests(unittest.TestCase):

    def setUp(self):
        self.helper = history.HistoryTests()
        self.state = self.helper.base_state()

        self.unknown = Provenance(
            Source.DOLPHIN,
            Certainty.UNKNOWN
        )

    def event(self, *args, **kwargs):
        return self.helper.event(*args, **kwargs)

    def test_unknown_hp_preserves_last_known(self):
        state = reduce_event(
            self.state,
            self.helper.hp_event(7)
        )

        state = reduce_event(
            state,
            self.event(
                8, EventType.HP_OBSERVED,
                {"kind": "UNKNOWN"},
                target="enemy-001",
                provenance=self.unknown
            )
        )

        member = state.pokemon["enemy-001"]

        self.assertEqual(
            member["hp"]["value"]["percent"], 31.72
        )
        self.assertFalse(member["hp_fresh"])
        self.assertEqual(
            len(member["observation_history"]), 2
        )

    def test_unknown_status_preserves_last_known(self):
        state = reduce_event(
            self.state,
            self.event(
                7, EventType.STATUS_OBSERVED,
                {"status": "brn"},
                target="enemy-001"
            )
        )

        state = reduce_event(
            state,
            self.event(
                8, EventType.STATUS_OBSERVED,
                {"status": None},
                target="enemy-001",
                provenance=self.unknown
            )
        )

        member = state.pokemon["enemy-001"]

        self.assertEqual(
            member["status"]["value"], "brn"
        )
        self.assertFalse(member["status_fresh"])

    def test_unknown_pp_preserves_last_known(self):
        state = reduce_event(
            self.state,
            self.event(
                7, EventType.PP_OBSERVED,
                {
                    "move": "Crunch",
                    "current": 23,
                    "maximum": 24,
                },
                target="own-001"
            )
        )

        state = reduce_event(
            state,
            self.event(
                8, EventType.PP_OBSERVED,
                {"move": "Crunch"},
                target="own-001",
                provenance=self.unknown
            )
        )

        member = state.pokemon["own-001"]

        self.assertEqual(
            member["pp"]["Crunch"]["value"]["current"],
            23
        )
        self.assertFalse(
            member["pp_fresh"]["Crunch"]
        )

    def test_positive_hp_after_faint_rejected(self):
        state = reduce_event(
            self.state,
            self.event(
                7, EventType.FAINT,
                target="enemy-001",
                provenance=history.CONFIRMED
            )
        )

        with self.assertRaises(ValueError):
            reduce_event(
                state,
                self.helper.hp_event(8)
            )

    def test_zero_hp_after_faint_allowed(self):
        state = reduce_event(
            self.state,
            self.event(
                7, EventType.FAINT,
                target="enemy-001",
                provenance=history.CONFIRMED
            )
        )

        state = reduce_event(
            state,
            self.event(
                8, EventType.HP_OBSERVED,
                {"kind": "PERCENT", "percent": 0},
                target="enemy-001"
            )
        )

        self.assertTrue(
            state.pokemon["enemy-001"]["fainted"]["value"]
        )

    def test_enemy_exact_pp_rejected(self):
        with self.assertRaises(ValueError):
            reduce_event(
                self.state,
                self.event(
                    7, EventType.PP_OBSERVED,
                    {
                        "move": "Gyro Ball",
                        "current": 4,
                        "maximum": 8,
                    },
                    target="enemy-001"
                )
            )

    def test_unexpected_payload_rejected(self):
        with self.assertRaises(ValueError):
            reduce_event(
                self.state,
                self.event(
                    7, EventType.HP_OBSERVED,
                    {
                        "kind": "PERCENT",
                        "percent": 31.72,
                        "hidden_hp": 50,
                    },
                    target="enemy-001"
                )
            )

    def test_selection_cannot_confirm_execution(self):
        with self.assertRaises(ValueError):
            reduce_event(
                self.state,
                self.helper.action(
                    7, EventType.ACTION_SELECTED,
                    {"move_executed": True}
                )
            )

    def test_reconciliation_contradiction(self):
        events = self.helper.base_events()
        events += self.helper.action_events()[:2]

        state = replay("battle-001", events)

        with self.assertRaises(ValueError):
            reduce_event(
                state,
                self.helper.action(
                    9, EventType.ACTION_RECONCILED,
                    {"input_submitted": False}
                )
            )

    def test_sequence_independent_of_timestamp(self):
        event = replace(
            self.helper.hp_event(7),
            occurred_at="2026-11-29T08:59:59+09:00"
        )

        state = reduce_event(self.state, event)

        self.assertEqual(state.last_sequence, 7)

    def test_rejected_event_preserves_state(self):
        before = content_hash(self.state)

        with self.assertRaises(ValueError):
            reduce_event(
                self.state,
                self.event(
                    7, EventType.HP_OBSERVED,
                    {"kind": "PERCENT", "percent": 200},
                    target="enemy-001"
                )
            )

        self.assertEqual(
            content_hash(self.state), before
        )


if __name__ == "__main__":
    unittest.main()
