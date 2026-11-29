import hashlib
import json
import subprocess
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from battle_information.database import connect_database
from battle_information.exporter import export_battle
from battle_information.records import (
    BattleRecord,
    EvidenceRecord,
    ObservationRecord,
)
from battle_information.schema import (
    BattleEvent,
    EventType,
    Source,
    Certainty,
    Provenance,
    Outcome,
)
from battle_information.store import (
    BattleInformationStore,
    MissingRecordError,
    RecordIntegrityError,
)


TIME = "2026-11-29T00:00:00+00:00"


class ExporterTests(unittest.TestCase):

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)

        self.path = Path(self.temp.name) / "battle.db"

        self.store = BattleInformationStore.create(
            self.path
        )

        provenance = Provenance(
            source=Source.MANUAL,
            certainty=Certainty.CONFIRMED,
            evidence_ids=("e1",),
        )

        self.store.save_bundle(
            battles=[
                BattleRecord(
                    battle_id="b1",
                    source=Source.DOLPHIN,
                    created_at=TIME,
                ),
                BattleRecord(
                    battle_id="b2",
                    source=Source.SHOWDOWN,
                    created_at=TIME,
                ),
            ],
            evidence=[
                EvidenceRecord(
                    evidence_id="e1",
                    battle_id="b1",
                    source=Source.MANUAL,
                    captured_at=TIME,
                    kind="manual",
                    description="Synthetic export evidence",
                )
            ],
            observations=[
                ObservationRecord(
                    observation_id="o1",
                    battle_id="b1",
                    observed_at=TIME,
                    provenance=provenance,
                    kind="test",
                    payload={"hp_percent": 31.72},
                )
            ],
            events=[
                BattleEvent(
                    event_id="event-1",
                    battle_id="b1",
                    sequence=1,
                    event_type=EventType.BATTLE_STARTED,
                    occurred_at=TIME,
                    provenance=provenance,
                ),
                BattleEvent(
                    event_id="event-2",
                    battle_id="b1",
                    sequence=2,
                    event_type=EventType.BATTLE_ENDED,
                    occurred_at=TIME,
                    provenance=provenance,
                    payload={
                        "outcome": Outcome.LOSS.value
                    },
                ),
            ],
        )

        self.store.save_checkpoint("b1", 1)

    def digest(self):
        return hashlib.sha256(
            self.path.read_bytes()
        ).hexdigest()

    def export(self):
        return export_battle(self.path, "b1")

    def test_export_versions(self):
        result = self.export()

        self.assertEqual(result["export_version"], 1)
        self.assertEqual(result["database_version"], 1)
        self.assertEqual(result["schema_version"], 1)

    def test_export_records(self):
        result = self.export()

        self.assertEqual(len(result["events"]), 2)
        self.assertEqual(len(result["evidence"]), 1)
        self.assertEqual(len(result["observations"]), 1)

    def test_export_state(self):
        result = self.export()

        self.assertEqual(
            result["state"]["outcome"],
            Outcome.LOSS.value,
        )

        self.assertEqual(result["last_sequence"], 2)

    def test_export_precision(self):
        self.assertEqual(
            self.export()["observations"][0]
            ["payload"]["hp_percent"],
            31.72,
        )

    def test_checkpoint_count(self):
        self.assertEqual(
            self.export()["checkpoint_count"], 1
        )

    def test_export_safety_flags(self):
        result = self.export()

        self.assertTrue(result["read_only"])
        self.assertFalse(result["execution_authorized"])
        self.assertFalse(result["ready_for_execution"])
        self.assertFalse(result["ready_for_ai"])

    def test_battle_isolation(self):
        result = export_battle(self.path, "b2")

        self.assertEqual(result["events"], [])
        self.assertEqual(result["evidence"], [])
        self.assertEqual(result["observations"], [])
        self.assertEqual(result["last_sequence"], 0)

    def test_export_determinism(self):
        self.assertEqual(self.export(), self.export())

    def test_export_preserves_database(self):
        before = self.digest()
        self.export()
        self.assertEqual(before, self.digest())

    def test_missing_battle(self):
        with self.assertRaises(MissingRecordError):
            export_battle(self.path, "missing")

    def test_missing_database_not_created(self):
        missing = self.path.parent / "missing.db"

        with self.assertRaises(Exception):
            export_battle(missing, "b1")

        self.assertFalse(missing.exists())

    def test_corrupt_event_rejected(self):
        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE events SET content_hash = ?",
                ("0" * 64,),
            )

        with self.assertRaises(RecordIntegrityError):
            self.export()

    def test_corrupt_checkpoint_rejected(self):
        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE state_checkpoints "
                "SET state_hash = ?",
                ("0" * 64,),
            )

        with self.assertRaises(RecordIntegrityError):
            self.export()

    def test_corrupt_observation_rejected(self):
        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE observations "
                "SET content_hash = ?",
                ("0" * 64,),
            )

        with self.assertRaises(RecordIntegrityError):
            self.export()

    def test_cli_json_output(self):
        result = subprocess.run(
            [
                sys.executable,
                "-B",
                "-m",
                "battle_information.exporter",
                "--database",
                str(self.path),
                "--battle-id",
                "b1",
            ],
            capture_output=True,
            check=True,
            timeout=30,
        )

        self.assertEqual(
            json.loads(result.stdout),
            self.export(),
        )

    def test_cli_failure_no_json(self):
        result = subprocess.run(
            [
                sys.executable,
                "-B",
                "-m",
                "battle_information.exporter",
                "--database",
                str(self.path),
                "--battle-id",
                "missing",
            ],
            capture_output=True,
            timeout=30,
        )

        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(result.stdout, b"")


if __name__ == "__main__":
    unittest.main()
