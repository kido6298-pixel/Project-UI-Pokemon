import hashlib
import tempfile
import unittest
from contextlib import closing
from dataclasses import replace
from pathlib import Path

from battle_information.database import (
    connect_database,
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
)
from battle_information.store import (
    BattleInformationStore,
    RecordConflictError,
    RecordIntegrityError,
    MissingRecordError,
)


TIME = "2026-11-29T00:00:00+00:00"


class StoreTests(unittest.TestCase):

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)

        self.path = Path(self.temp.name) / "battle.db"
        self.store = BattleInformationStore.create(
            self.path
        )

        self.battle = BattleRecord(
            battle_id="b1",
            source=Source.DOLPHIN,
            created_at=TIME,
        )

        self.evidence = EvidenceRecord(
            evidence_id="e1",
            battle_id="b1",
            source=Source.MANUAL,
            captured_at=TIME,
            kind="manual",
            description="Synthetic test evidence",
        )

        self.observation = ObservationRecord(
            observation_id="o1",
            battle_id="b1",
            observed_at=TIME,
            provenance=Provenance(
                source=Source.MANUAL,
                certainty=Certainty.CONFIRMED,
                evidence_ids=("e1",),
            ),
            kind="test",
            payload={"hp_percent": 42.5},
            pokemon_id="enemy-1",
        )

    def seed(self):
        return self.store.save_bundle(
            battles=[self.battle],
            evidence=[self.evidence],
            observations=[self.observation],
        )

    def digest(self):
        return hashlib.sha256(
            self.path.read_bytes()
        ).hexdigest()

    def test_battle_roundtrip(self):
        self.assertTrue(
            self.store.save_battle(self.battle)
        )
        self.assertEqual(
            self.store.get_battle("b1"), self.battle
        )

    def test_evidence_roundtrip(self):
        self.seed()
        self.assertEqual(
            self.store.get_evidence("b1", "e1"),
            self.evidence,
        )

    def test_observation_roundtrip(self):
        self.seed()
        self.assertEqual(
            self.store.get_observation("b1", "o1"),
            self.observation,
        )

    def test_bundle_counts(self):
        self.assertEqual(
            self.seed(),
            {
                "battles": 1,
                "evidence": 1,
                "observations": 1,
            },
        )

    def test_duplicate_bundle(self):
        self.seed()
        before = self.digest()

        self.assertEqual(
            self.seed(),
            {
                "battles": 0,
                "evidence": 0,
                "observations": 0,
            },
        )

        self.assertEqual(before, self.digest())

    def test_duplicate_battle(self):
        self.seed()
        self.assertFalse(
            self.store.save_battle(self.battle)
        )

    def test_duplicate_evidence(self):
        self.seed()
        self.assertFalse(
            self.store.save_evidence(self.evidence)
        )

    def test_duplicate_observation(self):
        self.seed()
        self.assertFalse(
            self.store.save_observation(
                self.observation
            )
        )

    def test_conflicting_battle(self):
        self.seed()

        with self.assertRaises(RecordConflictError):
            self.store.save_battle(
                replace(
                    self.battle,
                    source=Source.SHOWDOWN,
                )
            )

    def test_conflicting_evidence(self):
        self.seed()

        with self.assertRaises(RecordConflictError):
            self.store.save_evidence(
                replace(
                    self.evidence,
                    description="Different evidence",
                )
            )

    def test_conflicting_observation(self):
        self.seed()

        with self.assertRaises(RecordConflictError):
            self.store.save_observation(
                replace(
                    self.observation,
                    payload={"hp_percent": 80},
                )
            )

    def test_orphan_evidence(self):
        with self.assertRaises(MissingRecordError):
            self.store.save_evidence(self.evidence)

    def test_orphan_observation(self):
        with self.assertRaises(MissingRecordError):
            self.store.save_observation(
                self.observation
            )

    def test_missing_evidence(self):
        self.store.save_battle(self.battle)

        with self.assertRaises(MissingRecordError):
            self.store.save_observation(
                self.observation
            )

        self.assertIsNone(
            self.store.get_observation("b1", "o1")
        )

    def test_cross_battle_evidence(self):
        self.seed()

        self.store.save_battle(
            replace(self.battle, battle_id="b2")
        )

        with self.assertRaises(MissingRecordError):
            self.store.save_observation(
                replace(
                    self.observation,
                    battle_id="b2",
                )
            )

    def test_same_evidence_id_other_battle(self):
        self.seed()

        self.store.save_battle(
            replace(self.battle, battle_id="b2")
        )

        other = replace(
            self.evidence,
            battle_id="b2",
        )

        self.assertTrue(
            self.store.save_evidence(other)
        )

        self.assertEqual(
            self.store.get_evidence("b2", "e1"),
            other,
        )

    def test_bundle_rollback(self):
        invalid = replace(
            self.observation,
            provenance=Provenance(
                source=Source.MANUAL,
                certainty=Certainty.CONFIRMED,
                evidence_ids=("missing",),
            ),
        )

        with self.assertRaises(MissingRecordError):
            self.store.save_bundle(
                battles=[self.battle],
                evidence=[self.evidence],
                observations=[invalid],
            )

        self.assertIsNone(
            self.store.get_battle("b1")
        )

        self.assertIsNone(
            self.store.get_evidence("b1", "e1")
        )

    def test_conflict_rollback(self):
        self.seed()

        with self.assertRaises(RecordConflictError):
            self.store.save_bundle(
                evidence=[
                    replace(
                        self.evidence,
                        evidence_id="e2",
                    ),
                    replace(
                        self.evidence,
                        description="Conflict",
                    ),
                ],
            )

        self.assertIsNone(
            self.store.get_evidence("b1", "e2")
        )

    def test_hash_tampering(self):
        self.seed()

        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE observations "
                "SET content_hash = ?",
                ("0" * 64,),
            )

        with self.assertRaises(RecordIntegrityError):
            self.store.get_observation("b1", "o1")

    def test_index_tampering(self):
        self.seed()

        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE evidence SET captured_at = ?",
                ("invalid",),
            )

        with self.assertRaises(RecordIntegrityError):
            self.store.get_evidence("b1", "e1")

    def test_missing_evidence_link(self):
        self.seed()

        with closing(connect_database(self.path)) as db:
            db.execute(
                "DELETE FROM observation_evidence"
            )

        with self.assertRaises(RecordIntegrityError):
            self.store.get_observation("b1", "o1")

    def test_read_preserves_hash(self):
        self.seed()
        before = self.digest()

        self.store.get_battle("b1")
        self.store.get_evidence("b1", "e1")
        self.store.get_observation("b1", "o1")

        self.assertEqual(before, self.digest())

    def test_reopen(self):
        self.seed()

        other = BattleInformationStore(self.path)

        self.assertEqual(
            other.get_observation("b1", "o1"),
            self.observation,
        )

    def test_missing_record(self):
        self.assertIsNone(
            self.store.get_battle("missing")
        )

    def test_invalid_record_type(self):
        with self.assertRaises(TypeError):
            self.store.save_battle({})

    def test_new_active_battle_rejected(self):
        with self.assertRaises(ValueError):
            self.store.save_battle(
                replace(
                    self.battle,
                    status=BattleStatus.ACTIVE,
                )
            )


if __name__ == "__main__":
    unittest.main()
