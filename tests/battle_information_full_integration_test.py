import hashlib
import json
import statistics
import subprocess
import tempfile
import time
import unittest
from pathlib import Path

from battle_information_integration_test import (
    synthetic_battle,
    TIME,
)

from battle_information.records import (
    BattleRecord,
    EvidenceRecord,
    ObservationRecord,
)

from battle_information.schema import (
    Source,
    Certainty,
    Provenance,
    BattleStatus,
    Outcome,
)

from battle_information.reducer import replay
from battle_information.serialization import (
    canonical_json,
    normalize,
)

from battle_information.database import check_database
from battle_information.exporter import export_battle
from battle_information.store import BattleInformationStore


BATTLE_ID = "synthetic-battle-001"

ROOT = Path(__file__).resolve().parents[1]

NODE_READER = r'''
const { readBattleInformation } = require(
    './src/battle_information_reader'
);

const result = readBattleInformation({
    databasePath: process.argv[1],
    battleId: process.argv[2],
});

process.stdout.write(JSON.stringify(result));
'''


class FullIntegrationTests(unittest.TestCase):

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)

        self.path = (
            Path(self.temp.name) / "battle.db"
        )

        self.events = synthetic_battle()

        self.expected = replay(
            BATTLE_ID, self.events
        )

        self.store = BattleInformationStore.create(
            self.path
        )

        self.battle = BattleRecord(
            battle_id=BATTLE_ID,
            source=Source.DOLPHIN,
            created_at=TIME,
        )

        self.evidence = [
            EvidenceRecord(
                evidence_id="synthetic-frame",
                battle_id=BATTLE_ID,
                source=Source.DOLPHIN,
                captured_at=TIME,
                kind="synthetic",
                description="Synthetic frame evidence",
            ),
            EvidenceRecord(
                evidence_id="synthetic-confirmation",
                battle_id=BATTLE_ID,
                source=Source.MANUAL,
                captured_at=TIME,
                kind="synthetic",
                description="Synthetic confirmation",
            ),
        ]

        self.observations = [
            ObservationRecord(
                observation_id="synthetic-hp",
                battle_id=BATTLE_ID,
                observed_at=TIME,
                provenance=Provenance(
                    Source.DOLPHIN,
                    Certainty.OBSERVED,
                    ("synthetic-frame",),
                ),
                kind="hp_percent",
                pokemon_id="enemy-002",
                payload={"hp_percent": 31.72},
            ),
        ]

        self.counts = self.seed()

        for sequence in (8, 16, len(self.events)):
            self.store.save_checkpoint(
                BATTLE_ID, sequence
            )

    def seed(self):
        return self.store.save_bundle(
            battles=[self.battle],
            evidence=self.evidence,
            observations=self.observations,
            events=self.events,
        )

    def digest(self):
        return hashlib.sha256(
            self.path.read_bytes()
        ).hexdigest()

    def node_export(self):
        result = subprocess.run(
            [
                "node",
                "-e",
                NODE_READER,
                str(self.path),
                BATTLE_ID,
            ],
            cwd=ROOT,
            capture_output=True,
            check=True,
            timeout=45,
        )

        return json.loads(result.stdout)

    def python_export(self):
        return export_battle(
            self.path, BATTLE_ID
        )

    def test_complete_bundle(self):
        self.assertEqual(len(self.events), 29)

        self.assertEqual(
            self.counts,
            {
                "battles": 1,
                "evidence": 2,
                "observations": 1,
                "events": 29,
            },
        )

    def test_database_integrity(self):
        result = check_database(self.path)

        self.assertEqual(result["integrity"], "ok")
        self.assertEqual(result["foreign_key_errors"], 0)

    def test_all_events_preserved(self):
        self.assertEqual(
            canonical_json(
                self.store.get_events(BATTLE_ID)
            ),
            canonical_json(self.events),
        )

    def test_state_matches_original_reducer(self):
        self.assertEqual(
            canonical_json(
                self.store.get_state(BATTLE_ID)
            ),
            canonical_json(self.expected),
        )

    def test_checkpoint_restore_matches(self):
        self.assertEqual(
            canonical_json(
                self.store.restore_state(BATTLE_ID)
            ),
            canonical_json(self.expected),
        )

        self.assertEqual(
            self.store.verify_checkpoints(BATTLE_ID),
            3,
        )

    def test_historical_checkpoints(self):
        for sequence in (8, 16, 29):
            with self.subTest(sequence=sequence):
                expected = replay(
                    BATTLE_ID,
                    self.events[:sequence],
                )

                actual = self.store.get_checkpoint(
                    BATTLE_ID, sequence
                )

                self.assertEqual(
                    canonical_json(actual),
                    canonical_json(expected),
                )

    def test_complete_duplicate_import(self):
        before = self.digest()

        self.assertEqual(
            self.seed(),
            {
                "battles": 0,
                "evidence": 0,
                "observations": 0,
                "events": 0,
            },
        )

        self.assertEqual(before, self.digest())

    def test_node_python_export_equivalence(self):
        self.assertEqual(
            self.node_export(),
            self.python_export(),
        )

    def test_node_event_history(self):
        data = self.node_export()

        self.assertEqual(
            data["events"],
            normalize(self.events),
        )

        self.assertEqual(
            data["last_sequence"], 29
        )

    def test_node_complete_state(self):
        data = self.node_export()
        state = data["state"]

        self.assertEqual(
            state,
            normalize(self.expected),
        )

        self.assertEqual(
            state["status"],
            BattleStatus.FINISHED.value,
        )

        self.assertEqual(
            state["outcome"],
            Outcome.LOSS.value,
        )

        self.assertEqual(len(state["pokemon"]), 5)

    def test_node_hp_precision(self):
        data = self.node_export()
        members = data["state"]["pokemon"]

        self.assertEqual(
            members["enemy-001"]
            ["hp"]["value"]["percent"],
            42.5,
        )

        self.assertEqual(
            members["enemy-002"]
            ["hp"]["value"]["percent"],
            31.72,
        )

        self.assertEqual(
            members["own-003"]
            ["hp"]["value"]["current"],
            46,
        )

        self.assertFalse(
            members["enemy-001"]["hp_fresh"]
        )

        self.assertFalse(
            members["own-003"]["hp_fresh"]
        )

    def test_node_pp_status_item(self):
        members = self.node_export()[
            "state"
        ]["pokemon"]

        self.assertEqual(
            members["own-002"]["pp"]
            ["Earthquake"]["value"]["current"],
            15,
        )

        self.assertFalse(
            members["own-002"]
            ["pp_fresh"]["Earthquake"]
        )

        self.assertEqual(
            members["enemy-002"]
            ["status"]["value"],
            "brn",
        )

        self.assertEqual(
            members["enemy-002"]
            ["item"]["value"],
            "Quick Claw",
        )

    def test_node_unexecuted_action(self):
        state = self.node_export()["state"]

        action = state["actions"][
            "decision-final"
        ]

        self.assertEqual(
            action["stage"],
            "ACTION_RECONCILED",
        )

        self.assertEqual(
            len(action["history"]), 3
        )

        self.assertEqual(
            state["pokemon"]["own-003"]
            ["known_moves"],
            ["Fire Punch"],
        )

        event = next(
            event
            for event in self.events
            if event.event_type.value
            == "ACTION_RECONCILED"
        )

        self.assertFalse(
            event.payload["verification"]
            ["move_executed"]
        )

        self.assertIsNone(
            event.payload["verification"]
            ["pp_consumption_verified"]
        )

    def test_node_fainted_members(self):
        state = self.node_export()["state"]

        for pokemon_id in (
            "own-001",
            "own-002",
            "own-003",
        ):
            self.assertTrue(
                state["pokemon"][pokemon_id]
                ["fainted"]["value"]
            )

        self.assertNotIn(
            "OWN", state["active"]
        )

    def test_node_safety_flags(self):
        data = self.node_export()

        self.assertTrue(data["read_only"])
        self.assertFalse(data["ready_for_ai"])
        self.assertFalse(data["ready_for_execution"])
        self.assertFalse(data["execution_authorized"])

        self.assertEqual(
            data["export_scope"],
            "diagnostic",
        )

    def test_node_repeated_read_and_benchmark(self):
        before = self.digest()

        expected = self.python_export()

        python_times = []
        node_times = []

        for _ in range(5):
            start = time.perf_counter()

            result = self.python_export()

            python_times.append(
                (time.perf_counter() - start) * 1000
            )

            self.assertEqual(result, expected)

            start = time.perf_counter()

            result = self.node_export()

            node_times.append(
                (time.perf_counter() - start) * 1000
            )

            self.assertEqual(result, expected)

        self.assertEqual(before, self.digest())

        report = {
            "event_count": len(self.events),
            "checkpoint_count": 3,
            "database_bytes": self.path.stat().st_size,
            "json_bytes": len(
                canonical_json(expected).encode("utf-8")
            ),
            "samples": 5,
            "python_ms": {
                "min": round(min(python_times), 3),
                "median": round(
                    statistics.median(python_times), 3
                ),
                "max": round(max(python_times), 3),
            },
            "node_end_to_end_ms": {
                "min": round(min(node_times), 3),
                "median": round(
                    statistics.median(node_times), 3
                ),
                "max": round(max(node_times), 3),
            },
            "database_unchanged": True,
        }

        print(
            "\\n=== INTEGRATION BENCHMARK ==="
        )

        print(json.dumps(
            report,
            indent=2,
            ensure_ascii=False,
        ))

    def test_reopen_database(self):
        reopened = BattleInformationStore(
            self.path
        )

        self.assertEqual(
            canonical_json(
                reopened.restore_state(BATTLE_ID)
            ),
            canonical_json(self.expected),
        )


if __name__ == "__main__":
    unittest.main()
