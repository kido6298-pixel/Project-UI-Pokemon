import hashlib
import tempfile
import unittest
from contextlib import closing
from dataclasses import replace
from pathlib import Path

from battle_information.database import connect_database
from battle_information.records import (
    BattleRecord,
    EvidenceRecord,
    ObservationRecord,
)
from battle_information.schema import (
    BattleEvent,
    BattleStatus,
    Certainty,
    EventType,
    Outcome,
    Provenance,
    Source,
)
from battle_information.serialization import canonical_json
from battle_information.store import (
    BattleInformationStore,
    MissingRecordError,
    RecordIntegrityError,
)


TIME = "2026-11-29T00:00:00+00:00"


class CheckpointTests(unittest.TestCase):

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
            description="Synthetic checkpoint evidence",
        )

        self.provenance = Provenance(
            source=Source.MANUAL,
            certainty=Certainty.CONFIRMED,
            evidence_ids=("e1",),
        )

        self.observation = ObservationRecord(
            observation_id="o1",
            battle_id="b1",
            observed_at=TIME,
            provenance=self.provenance,
            kind="test",
            payload={"hp_percent": 42.5},
        )

        self.start = BattleEvent(
            event_id="event-1",
            battle_id="b1",
            sequence=1,
            event_type=EventType.BATTLE_STARTED,
            occurred_at=TIME,
            provenance=self.provenance,
        )

        self.end = BattleEvent(
            event_id="event-2",
            battle_id="b1",
            sequence=2,
            event_type=EventType.BATTLE_ENDED,
            occurred_at=TIME,
            provenance=self.provenance,
            payload={"outcome": Outcome.LOSS.value},
        )

    def seed(self, *, finished=True):
        return self.store.save_bundle(
            battles=[self.battle],
            evidence=[self.evidence],
            observations=[self.observation],
            events=(
                [self.start, self.end]
                if finished else [self.start]
            ),
        )

    def digest(self):
        return hashlib.sha256(
            self.path.read_bytes()
        ).hexdigest()

    def test_mixed_bundle(self):
        self.assertEqual(
            self.seed(),
            {
                "battles": 1,
                "evidence": 1,
                "observations": 1,
                "events": 2,
            },
        )

    def test_mixed_bundle_duplicate(self):
        self.seed()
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

    def test_mixed_bundle_rollback(self):
        invalid = replace(self.end, sequence=4)

        with self.assertRaises(ValueError):
            self.store.save_bundle(
                battles=[self.battle],
                evidence=[self.evidence],
                observations=[self.observation],
                events=[self.start, invalid],
            )

        self.assertIsNone(
            self.store.get_battle("b1")
        )

        with closing(connect_database(
            self.path, read_only=True
        )) as db:

            for table in (
                "battles",
                "evidence",
                "observations",
                "observation_evidence",
                "events",
                "event_evidence",
            ):
                count = db.execute(
                    "SELECT COUNT(*) FROM " + table
                ).fetchone()[0]

                self.assertEqual(count, 0, table)

    def test_checkpoint_creation(self):
        self.seed()

        self.assertTrue(
            self.store.save_checkpoint("b1")
        )

    def test_checkpoint_roundtrip(self):
        self.seed()
        self.store.save_checkpoint("b1")

        self.assertEqual(
            canonical_json(
                self.store.get_checkpoint("b1")
            ),
            canonical_json(
                self.store.get_state("b1")
            ),
        )

    def test_historical_checkpoint(self):
        self.seed()
        self.store.save_checkpoint("b1", 1)

        state = self.store.get_checkpoint("b1", 1)

        self.assertEqual(
            state.status, BattleStatus.ACTIVE
        )

        self.assertEqual(state.last_sequence, 1)

    def test_latest_checkpoint(self):
        self.seed()

        self.store.save_checkpoint("b1", 1)
        self.store.save_checkpoint("b1", 2)

        self.assertEqual(
            self.store.get_checkpoint(
                "b1"
            ).last_sequence,
            2,
        )

    def test_duplicate_checkpoint(self):
        self.seed()
        self.store.save_checkpoint("b1")

        before = self.digest()

        self.assertFalse(
            self.store.save_checkpoint("b1")
        )

        self.assertEqual(before, self.digest())

    def test_checkpoint_without_events(self):
        self.store.save_battle(self.battle)

        with self.assertRaises(ValueError):
            self.store.save_checkpoint("b1")

    def test_checkpoint_unknown_battle(self):
        with self.assertRaises(MissingRecordError):
            self.store.save_checkpoint("missing")

    def test_checkpoint_future_sequence(self):
        self.seed()

        with self.assertRaises(ValueError):
            self.store.save_checkpoint("b1", 3)

    def test_invalid_checkpoint_sequence(self):
        self.seed()

        for sequence in (0, -1, True, 1.5, "1"):
            with self.subTest(sequence=sequence):
                with self.assertRaises(ValueError):
                    self.store.save_checkpoint(
                        "b1", sequence
                    )

    def test_missing_checkpoint(self):
        self.seed()

        self.assertIsNone(
            self.store.get_checkpoint("b1")
        )

    def test_restore_without_checkpoint(self):
        self.seed()

        self.assertEqual(
            canonical_json(
                self.store.restore_state("b1")
            ),
            canonical_json(
                self.store.get_state("b1")
            ),
        )

    def test_restore_with_later_events(self):
        self.seed(finished=False)
        self.store.save_checkpoint("b1")

        self.store.save_event(self.end)

        state = self.store.restore_state("b1")

        self.assertEqual(
            state.status, BattleStatus.FINISHED
        )

        self.assertEqual(state.outcome, Outcome.LOSS)

        self.assertEqual(
            canonical_json(state),
            canonical_json(
                self.store.get_state("b1")
            ),
        )

    def test_reopen_restore(self):
        self.seed()
        self.store.save_checkpoint("b1", 1)

        other = BattleInformationStore(self.path)

        self.assertEqual(
            canonical_json(
                other.restore_state("b1")
            ),
            canonical_json(
                self.store.get_state("b1")
            ),
        )

    def test_state_hash_tampering(self):
        self.seed()
        self.store.save_checkpoint("b1")

        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE state_checkpoints "
                "SET state_hash = ?",
                ("0" * 64,),
            )

        with self.assertRaises(RecordIntegrityError):
            self.store.get_checkpoint("b1")

    def test_state_json_tampering(self):
        self.seed()
        self.store.save_checkpoint("b1")

        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE state_checkpoints "
                "SET state_json = '{}'"
            )

        with self.assertRaises(RecordIntegrityError):
            self.store.restore_state("b1")

    def test_chain_hash_tampering(self):
        self.seed()
        self.store.save_checkpoint("b1")

        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE state_checkpoints "
                "SET event_chain_hash = ?",
                ("0" * 64,),
            )

        with self.assertRaises(RecordIntegrityError):
            self.store.get_checkpoint("b1")

    def test_event_history_tampering(self):
        self.seed()
        self.store.save_checkpoint("b1")

        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE events SET content_hash = ? "
                "WHERE sequence = 1",
                ("0" * 64,),
            )

        with self.assertRaises(RecordIntegrityError):
            self.store.restore_state("b1")

    def test_corrupt_checkpoint_not_overwritten(self):
        self.seed()
        self.store.save_checkpoint("b1")

        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE state_checkpoints "
                "SET state_hash = ?",
                ("0" * 64,),
            )

        before = self.digest()

        with self.assertRaises(RecordIntegrityError):
            self.store.save_checkpoint("b1")

        self.assertEqual(before, self.digest())

    def test_verify_all_checkpoints(self):
        self.seed()
        self.store.save_checkpoint("b1", 1)
        self.store.save_checkpoint("b1", 2)

        self.assertEqual(
            self.store.verify_checkpoints("b1"),
            2,
        )

    def test_verify_historical_corruption(self):
        self.seed()
        self.store.save_checkpoint("b1", 1)
        self.store.save_checkpoint("b1", 2)

        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE state_checkpoints "
                "SET state_hash = ? WHERE sequence = 1",
                ("0" * 64,),
            )

        with self.assertRaises(RecordIntegrityError):
            self.store.verify_checkpoints("b1")

    def test_read_preserves_hash(self):
        self.seed()
        self.store.save_checkpoint("b1", 1)

        before = self.digest()

        self.store.get_checkpoint("b1")
        self.store.restore_state("b1")
        self.store.verify_checkpoints("b1")

        self.assertEqual(before, self.digest())


if __name__ == "__main__":
    unittest.main()
