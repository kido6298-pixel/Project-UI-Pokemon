"""Regression tests for historical battle information."""

import tempfile
import unittest
from pathlib import Path
from dataclasses import replace
from collections import Counter

from battle_information.historical_importer import (
    build_import_bundle,
    SESSION_NAMES,
    COMPLETED_NAME,
    LEDGER_NAME,
)

from battle_information.historical_action_evidence import (
    enrich_action_observations,
)

from battle_information.serialization import (
    normalize,
    content_hash,
)

from battle_information.store import (
    BattleInformationStore,
    RecordConflictError,
)

from battle_information.exporter import export_battle


REPO = Path(__file__).resolve().parents[1]

SOURCE_ROOT = REPO / "data/dolphin/live"

SOURCE_NAMES = SESSION_NAMES + (
    COMPLETED_NAME,
    LEDGER_NAME,
)


@unittest.skipUnless(
    all(
        (SOURCE_ROOT / name).is_file()
        for name in SOURCE_NAMES
    ),
    "Local historical battle fixture unavailable",
)
class HistoricalImporterTests(unittest.TestCase):

    @classmethod
    def setUpClass(cls):
        cls.bundle = build_import_bundle(REPO)

        cls.state = normalize(cls.bundle["state"])

        cls.actions = sorted(
            [
                normalize(record.payload)
                for record in cls.bundle["observations"]
                if record.kind == "historical_action"
            ],
            key=lambda record: record["operation_index"],
        )

        cls.own = {
            member["species"]: member
            for member in cls.state["pokemon"].values()
            if member["side"] == "OWN"
        }

        cls.enemy = {
            member["species"]: member
            for member in cls.state["pokemon"].values()
            if member["side"] == "ENEMY"
        }

        cls.records = {
            key: cls.bundle[key]
            for key in (
                "battles",
                "evidence",
                "observations",
                "events",
            )
        }

        cls.battle_id = cls.bundle["battles"][0].battle_id

    def create_store(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)

        path = Path(temp.name) / "test.db"

        store = BattleInformationStore.create(path)
        store.save_bundle(**self.records)

        return store, path

    def test_record_counts(self):
        expected = {
            "battles": 1,
            "evidence": 5,
            "observations": 31,
            "events": 62,
        }

        for key, count in expected.items():
            self.assertEqual(
                len(self.bundle[key]), count
            )

    def test_history_not_duplicated(self):
        counts = Counter(
            record.kind
            for record in self.bundle["observations"]
        )

        self.assertEqual(
            counts["historical_session_entry"], 17
        )

        self.assertEqual(
            counts["historical_session_snapshot"], 3
        )

    def test_deterministic_import(self):
        self.assertEqual(
            content_hash(self.bundle),
            content_hash(build_import_bundle(REPO)),
        )

    def test_outcome(self):
        self.assertEqual(
            self.state["status"], "FINISHED"
        )

        self.assertEqual(
            self.state["outcome"], "LOSS"
        )

    def test_unknown_turn_and_time(self):
        self.assertIsNone(self.state["last_turn"])

        for event in self.bundle["events"]:
            self.assertIsNone(event.turn)
            self.assertIsNone(event.occurred_at)

    def test_own_party(self):
        self.assertEqual(len(self.own), 3)

        for species, maximum in (
            ("Garchomp", 184),
            ("Bronzong", 174),
            ("Tyranitar", 207),
        ):
            member = self.own[species]

            self.assertIs(
                member["fainted"]["value"], True
            )

            self.assertEqual(
                member["hp"]["value"]["current"], 0
            )

            self.assertEqual(
                member["hp"]["value"]["maximum"],
                maximum,
            )

    def test_enemy_hp_ranges(self):
        for species in ("Garchomp", "Tyranitar"):
            member = self.enemy[species]
            hp = member["hp"]["value"]

            self.assertEqual(hp["kind"], "RANGE")
            self.assertEqual(hp["lower_percent"], 0)
            self.assertEqual(hp["upper_percent"], 15)
            self.assertIs(member["hp_fresh"], False)

    def test_enemy_hidden_information(self):
        self.assertEqual(len(self.enemy), 3)

        for member in self.enemy.values():
            self.assertIsNone(member["ability"])
            self.assertIsNone(member["fainted"])

            self.assertNotEqual(
                member["hp"]["value"]["kind"],
                "EXACT",
            )

    def test_enemy_bronzong(self):
        member = self.enemy["Bronzong"]

        self.assertEqual(
            member["hp"]["value"]["percent"], 31.72
        )

        self.assertEqual(
            member["status"]["value"], "brn"
        )

        self.assertEqual(
            member["item"]["value"], "Quick Claw"
        )

        self.assertIn(
            "Gyro Ball", member["known_moves"]
        )

    def test_all_actions_preserved(self):
        self.assertEqual(len(self.actions), 9)

        self.assertEqual(
            [x["operation_index"] for x in self.actions],
            list(range(1, 10)),
        )

    def test_unlinked_actions_preserved(self):
        missing = [
            action["operation_index"]
            for action in self.actions
            if not action["history_links"]
        ]

        self.assertEqual(missing, [5, 9])

    def test_confirmed_input(self):
        self.assertIs(
            self.actions[0]["verification"][
                "input_submitted"
            ],
            True,
        )

    def test_confirmed_switches(self):
        for index, species in (
            (1, "Bronzong"),
            (5, "Tyranitar"),
        ):
            action = self.actions[index]

            self.assertIs(
                action["switch_verified"], True
            )

            self.assertEqual(
                action["switch_target"], species
            )

    def test_confirmed_pp_transitions(self):
        for index, before, after in (
            (2, 16, 15),
            (3, 15, 14),
            (7, 24, 23),
        ):
            pp = self.actions[index]["pp_consumption"]

            self.assertEqual(pp["before"], before)
            self.assertEqual(pp["after"], after)
            self.assertIs(pp["verified"], True)

    def test_unverified_pp_transition(self):
        pp = self.actions[6]["pp_consumption"]

        self.assertEqual(pp["before"], 24)
        self.assertEqual(pp["after"], 23)
        self.assertIsNone(pp["verified"])

    def test_missing_pp_not_invented(self):
        self.assertIsNone(
            self.actions[4]["pp_consumption"]
        )

    def test_final_action_not_executed(self):
        action = self.actions[-1]

        self.assertEqual(action["move"], "Crunch")

        self.assertIs(
            action["verification"]["input_submitted"],
            True,
        )

        self.assertIs(
            action["verification"]["move_executed"],
            False,
        )

        self.assertIsNone(
            action["verification"][
                "pp_consumption_verified"
            ]
        )

    def test_final_pp_not_fresh(self):
        for member in self.own.values():
            self.assertTrue(
                all(
                    value is False
                    for value in member["pp_fresh"].values()
                )
            )

    def test_no_false_inference_evidence(self):
        for action in self.actions:
            self.assertIs(
                action["normal_speed_evidence"], False
            )

            self.assertIs(
                action["direct_damage_evidence"], False
            )

    def test_quick_claw_order_exception(self):
        records = [
            normalize(record.payload)
            for record in self.bundle["observations"]
            if record.kind == "historical_manual_turn"
        ]

        self.assertEqual(len(records), 1)

        final = records[0]

        self.assertEqual(
            final["action_order_cause"],
            "quick_claw_activation",
        )

        self.assertIs(
            final["enemy_speed_unknown"], True
        )

    def test_no_execution_authorization(self):
        for action in self.actions:
            for key in (
                "execution_authorized",
                "ready_for_execution",
                "ready_for_ai",
            ):
                self.assertIs(action[key], False)

    def test_persistence(self):
        store, path = self.create_store()

        self.assertEqual(
            normalize(store.get_state(self.battle_id)),
            self.state,
        )

        for record in self.bundle["observations"]:
            restored = store.get_observation(
                self.battle_id,
                record.observation_id,
            )

            self.assertEqual(
                content_hash(restored),
                content_hash(record),
            )

    def test_checkpoint_restoration(self):
        store, path = self.create_store()

        for sequence in (1, 31, 62):
            store.save_checkpoint(
                self.battle_id, sequence
            )

        self.assertEqual(
            store.verify_checkpoints(self.battle_id),
            3,
        )

        self.assertEqual(
            normalize(store.restore_state(self.battle_id)),
            self.state,
        )

    def test_duplicate_import(self):
        store, path = self.create_store()

        before = path.read_bytes()

        result = store.save_bundle(**self.records)

        self.assertTrue(
            all(value == 0 for value in result.values())
        )

        self.assertEqual(path.read_bytes(), before)

    def test_conflicting_observation_rejected(self):
        store, path = self.create_store()

        original = self.bundle["observations"][0]

        payload = normalize(original.payload)
        payload["unexpected_change"] = True

        conflicting = replace(
            original,
            payload=payload,
        )

        before = path.read_bytes()

        with self.assertRaises(RecordConflictError):
            store.save_observation(conflicting)

        self.assertEqual(path.read_bytes(), before)

    def test_diagnostic_export(self):
        store, path = self.create_store()

        data = export_battle(path, self.battle_id)

        self.assertEqual(data["state"], self.state)

        self.assertIs(data["read_only"], True)
        self.assertIs(data["ready_for_ai"], False)
        self.assertIs(data["ready_for_execution"], False)
        self.assertIs(data["execution_authorized"], False)

    def test_source_files_unchanged(self):
        from hashlib import sha256

        for name, expected in (
            self.bundle["source_hashes"].items()
        ):
            actual = sha256(
                (SOURCE_ROOT / name).read_bytes()
            ).hexdigest()

            self.assertEqual(actual, expected)


if __name__ == "__main__":
    unittest.main()
