import unittest
from copy import deepcopy

from battle_information.historical_actions import (
    build_action_observations,
)
from battle_information.serialization import content_hash


TIME = "2026-11-29T00:00:00+00:00"


class HistoricalActionTests(unittest.TestCase):

    def setUp(self):
        self.rows = [
            {
                "decision_id": f"decision-{i}",
                "observation_id": f"observation-{i}",
                "state": "RECONCILED",
                "action": "move 2",
                "move": "Crunch",
                "note": "Historical action",
                "reserved_at": TIME,
                "updated_at": TIME,
            }
            for i in range(1, 3)
        ]

        self.completed = {
            "battle_finished": True,
            "pending_actions": 0,
            "reconciled_actions": 2,
            "action_history": [
                {
                    key: row[key]
                    for key in (
                        "decision_id", "state",
                        "action", "move", "note",
                    )
                }
                for row in self.rows
            ],
            "last_action": {
                "action": "move 2",
                "move": "Crunch",
                "ledger_state": "RECONCILED",
                "input_submitted": True,
                "move_executed": False,
                "pp_consumption_verified": False,
                "move_effect_verified": False,
            },
        }

    def build(self):
        return build_action_observations(
            "test-battle",
            self.completed,
            self.rows,
            ("ledger", "completed"),
        )

    def test_count(self):
        self.assertEqual(len(self.build()), 2)

    def test_order_independent_of_ledger_order(self):
        before = content_hash(self.build())
        self.rows.reverse()
        self.assertEqual(content_hash(self.build()), before)

    def test_operation_is_not_turn(self):
        for index, record in enumerate(self.build(), 1):
            self.assertEqual(
                record.payload["operation_index"], index
            )
            self.assertIsNone(record.payload["turn"])

    def test_unknown_execution_preserved(self):
        record = self.build()[0]
        self.assertIsNone(
            record.payload["verification"]["move_executed"]
        )

    def test_final_move_not_executed(self):
        record = self.build()[-1]
        self.assertIs(
            record.payload["verification"]["move_executed"],
            False,
        )

    def test_unverified_pp_is_unknown(self):
        record = self.build()[-1]
        self.assertIsNone(
            record.payload["verification"][
                "pp_consumption_verified"
            ]
        )

    def test_original_verification_preserved(self):
        record = self.build()[-1]
        self.assertIs(
            record.payload["source_final_action"][
                "pp_consumption_verified"
            ],
            False,
        )

    def test_no_execution_authorization(self):
        for record in self.build():
            for key in (
                "execution_authorized",
                "ready_for_execution",
                "ready_for_ai",
            ):
                self.assertIs(record.payload[key], False)

    def test_duplicate_rejected(self):
        self.rows[1] = deepcopy(self.rows[0])

        with self.assertRaises(ValueError):
            self.build()

    def test_mismatch_rejected(self):
        self.rows[0]["move"] = "Earthquake"

        with self.assertRaises(ValueError):
            self.build()

    def test_pending_rejected(self):
        self.completed["pending_actions"] = 1

        with self.assertRaises(ValueError):
            self.build()

    def test_unfinished_rejected(self):
        self.completed["battle_finished"] = False

        with self.assertRaises(ValueError):
            self.build()

    def test_missing_action_rejected(self):
        self.rows.pop()

        with self.assertRaises(ValueError):
            self.build()

    def test_deterministic_conversion(self):
        self.assertEqual(
            content_hash(self.build()),
            content_hash(self.build()),
        )

    def test_source_data_unchanged(self):
        before = deepcopy((self.completed, self.rows))
        self.build()
        self.assertEqual(
            (self.completed, self.rows), before
        )


if __name__ == "__main__":
    unittest.main()
