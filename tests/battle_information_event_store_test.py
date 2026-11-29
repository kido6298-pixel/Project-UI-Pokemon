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
from battle_information.reducer import replay
from battle_information.serialization import canonical_json
from battle_information.store import (
    BattleInformationStore,
    MissingRecordError,
    RecordConflictError,
    RecordIntegrityError,
)


TIME = "2026-11-29T00:00:00+00:00"


class EventStoreTests(unittest.TestCase):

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
            description="Synthetic event evidence",
        )

        self.provenance = Provenance(
            source=Source.MANUAL,
            certainty=Certainty.CONFIRMED,
            evidence_ids=("e1",),
        )

        self.store.save_bundle(
            battles=[self.battle],
            evidence=[self.evidence],
        )

        self.start = self.event(
            1, EventType.BATTLE_STARTED
        )

        self.end = self.event(
            2,
            EventType.BATTLE_ENDED,
            payload={"outcome": Outcome.LOSS.value},
        )

    def event(self, sequence, event_type, **kwargs):
        return BattleEvent(
            event_id="event-" + str(sequence),
            battle_id="b1",
            sequence=sequence,
            event_type=event_type,
            occurred_at=TIME,
            provenance=self.provenance,
            **kwargs,
        )

    def digest(self):
        return hashlib.sha256(
            self.path.read_bytes()
        ).hexdigest()

    def test_event_roundtrip(self):
        self.assertTrue(
            self.store.save_event(self.start)
        )

        self.assertEqual(
            self.store.get_event("b1", "event-1"),
            self.start,
        )

    def test_event_batch(self):
        self.assertEqual(
            self.store.save_events(
                [self.start, self.end]
            ),
            2,
        )

    def test_ordered_events(self):
        self.store.save_events(
            [self.start, self.end]
        )

        self.assertEqual(
            self.store.get_events("b1"),
            (self.start, self.end),
        )

    def test_empty_state(self):
        state = self.store.get_state("b1")

        self.assertEqual(
            state.status, BattleStatus.CREATED
        )

        self.assertEqual(state.last_sequence, 0)

    def test_active_state(self):
        self.store.save_event(self.start)

        self.assertEqual(
            self.store.get_state("b1").status,
            BattleStatus.ACTIVE,
        )

    def test_finished_state(self):
        self.store.save_events(
            [self.start, self.end]
        )

        state = self.store.get_state("b1")

        self.assertEqual(
            state.status, BattleStatus.FINISHED
        )

        self.assertEqual(state.outcome, Outcome.LOSS)

    def test_replay_equivalence(self):
        events = [self.start, self.end]

        self.store.save_events(events)

        expected = replay("b1", events)

        self.assertEqual(
            canonical_json(self.store.get_state("b1")),
            canonical_json(expected),
        )

    def test_duplicate_event(self):
        self.store.save_event(self.start)
        before = self.digest()

        self.assertFalse(
            self.store.save_event(self.start)
        )

        self.assertEqual(before, self.digest())

    def test_duplicate_after_finish(self):
        self.store.save_events(
            [self.start, self.end]
        )

        self.assertFalse(
            self.store.save_event(self.start)
        )

    def test_duplicate_batch(self):
        self.store.save_events(
            [self.start, self.end]
        )

        self.assertEqual(
            self.store.save_events(
                [self.start, self.end]
            ),
            0,
        )

    def test_duplicate_inside_batch(self):
        self.assertEqual(
            self.store.save_events(
                [self.start, self.start, self.end]
            ),
            2,
        )

    def test_conflicting_event_id(self):
        self.store.save_event(self.start)

        conflicting = replace(
            self.start,
            occurred_at="2026-11-29T00:01:00+00:00",
        )

        with self.assertRaises(RecordConflictError):
            self.store.save_event(conflicting)

    def test_conflicting_sequence(self):
        self.store.save_event(self.start)

        conflicting = replace(
            self.start,
            event_id="different-id",
        )

        with self.assertRaises(RecordConflictError):
            self.store.save_event(conflicting)

    def test_sequence_gap(self):
        self.store.save_event(self.start)

        with self.assertRaises(ValueError):
            self.store.save_event(
                replace(self.end, sequence=3)
            )

        self.assertEqual(
            len(self.store.get_events("b1")), 1
        )

    def test_end_without_start(self):
        with self.assertRaises(ValueError):
            self.store.save_event(
                replace(self.end, sequence=1)
            )

    def test_event_after_finish(self):
        self.store.save_events(
            [self.start, self.end]
        )

        with self.assertRaises(ValueError):
            self.store.save_event(
                self.event(
                    3, EventType.BATTLE_STARTED
                )
            )

    def test_unknown_battle(self):
        with self.assertRaises(MissingRecordError):
            self.store.save_event(
                replace(
                    self.start,
                    battle_id="missing",
                )
            )

    def test_unknown_evidence(self):
        event = replace(
            self.start,
            provenance=replace(
                self.provenance,
                evidence_ids=("missing",),
            ),
        )

        with self.assertRaises(MissingRecordError):
            self.store.save_event(event)

    def test_cross_battle_evidence(self):
        self.store.save_battle(
            replace(self.battle, battle_id="b2")
        )

        with self.assertRaises(MissingRecordError):
            self.store.save_event(
                replace(
                    self.start,
                    battle_id="b2",
                )
            )

    def test_batch_rollback(self):
        invalid = replace(self.end, sequence=4)

        with self.assertRaises(ValueError):
            self.store.save_events(
                [self.start, invalid]
            )

        self.assertEqual(
            self.store.get_events("b1"), ()
        )

    def test_conflict_batch_rollback(self):
        conflicting = replace(
            self.start,
            event_id="conflict",
        )

        with self.assertRaises(RecordConflictError):
            self.store.save_events(
                [self.start, conflicting]
            )

        self.assertEqual(
            self.store.get_events("b1"), ()
        )

    def test_event_hash_tampering(self):
        self.store.save_event(self.start)

        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE events SET content_hash = ?",
                ("0" * 64,),
            )

        with self.assertRaises(RecordIntegrityError):
            self.store.get_event("b1", "event-1")

    def test_event_index_tampering(self):
        self.store.save_event(self.start)

        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE events SET occurred_at = ?",
                ("invalid",),
            )

        with self.assertRaises(RecordIntegrityError):
            self.store.get_events("b1")

    def test_event_link_tampering(self):
        self.store.save_event(self.start)

        with closing(connect_database(self.path)) as db:
            db.execute("DELETE FROM event_evidence")

        with self.assertRaises(RecordIntegrityError):
            self.store.get_state("b1")

    def test_reopen_and_replay(self):
        self.store.save_events(
            [self.start, self.end]
        )

        other = BattleInformationStore(self.path)

        self.assertEqual(
            canonical_json(other.get_state("b1")),
            canonical_json(self.store.get_state("b1")),
        )

    def test_read_preserves_hash(self):
        self.store.save_events(
            [self.start, self.end]
        )

        before = self.digest()

        self.store.get_events("b1")
        self.store.get_state("b1")

        self.assertEqual(before, self.digest())

    def test_missing_event(self):
        self.assertIsNone(
            self.store.get_event("b1", "missing")
        )

    def test_invalid_event_type(self):
        with self.assertRaises(TypeError):
            self.store.save_event({})

    def test_battle_creation_record_immutable(self):
        self.store.save_events(
            [self.start, self.end]
        )

        self.assertEqual(
            self.store.get_battle("b1"),
            self.battle,
        )

        self.assertEqual(
            self.store.get_state("b1").status,
            BattleStatus.FINISHED,
        )


if __name__ == "__main__":
    unittest.main()
