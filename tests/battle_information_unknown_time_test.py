import tempfile
import unittest
from pathlib import Path
from dataclasses import replace

from battle_information.schema import (
    BattleEvent,
    EventType,
    Source,
    Certainty,
    Provenance,
)

from battle_information.records import (
    BattleRecord,
    EvidenceRecord,
    ObservationRecord,
)

from battle_information.store import (
    BattleInformationStore,
)

from battle_information.serialization import content_hash
from battle_information.exporter import export_battle


TIME = "2026-11-29T00:20:21+00:00"


class UnknownTimeTests(unittest.TestCase):

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)

        self.path = Path(self.temp.name) / "test.db"

        self.store = BattleInformationStore.create(
            self.path
        )

        self.battle = BattleRecord(
            battle_id="unknown-time",
            source=Source.DOLPHIN,
            created_at=TIME,
        )

        self.evidence = EvidenceRecord(
            evidence_id="evidence-1",
            battle_id=self.battle.battle_id,
            source=Source.DOLPHIN,
            captured_at=None,
            kind="historical_record",
            description="Unknown capture time",
        )

        self.provenance = Provenance(
            Source.DOLPHIN,
            Certainty.OBSERVED,
            ("evidence-1",),
        )

        self.observation = ObservationRecord(
            observation_id="observation-1",
            battle_id=self.battle.battle_id,
            observed_at=None,
            provenance=self.provenance,
            kind="historical_observation",
        )

        self.event = BattleEvent(
            event_id="event-1",
            battle_id=self.battle.battle_id,
            sequence=1,
            event_type=EventType.BATTLE_STARTED,
            occurred_at=None,
            provenance=self.provenance,
        )

        self.store.save_bundle(
            battles=[self.battle],
            evidence=[self.evidence],
            observations=[self.observation],
            events=[self.event],
        )

    def test_unknown_evidence_time(self):
        record = self.store.get_evidence(
            self.battle.battle_id,
            self.evidence.evidence_id,
        )

        self.assertIsNone(record.captured_at)

    def test_unknown_observation_time(self):
        record = self.store.get_observation(
            self.battle.battle_id,
            self.observation.observation_id,
        )

        self.assertIsNone(record.observed_at)

    def test_unknown_event_time(self):
        event = self.store.get_event(
            self.battle.battle_id,
            self.event.event_id,
        )

        self.assertIsNone(event.occurred_at)

    def test_unknown_start_time(self):
        state = self.store.get_state(
            self.battle.battle_id
        )

        self.assertIsNone(state.started_at)
        self.assertIsNone(state.last_event_at)

    def test_checkpoint_roundtrip(self):
        battle_id = self.battle.battle_id

        self.store.save_checkpoint(battle_id, 1)

        restored = self.store.restore_state(battle_id)
        expected = self.store.get_state(battle_id)

        self.assertEqual(
            content_hash(restored),
            content_hash(expected),
        )

    def test_export_null_time(self):
        data = export_battle(
            self.path,
            self.battle.battle_id,
        )

        self.assertIsNone(
            data["events"][0]["occurred_at"]
        )

        self.assertIsNone(
            data["observations"][0]["observed_at"]
        )

        self.assertIsNone(
            data["evidence"][0]["captured_at"]
        )

    def test_duplicate_unknown_time(self):
        self.assertFalse(
            self.store.save_event(self.event)
        )

    def test_invalid_timestamp_rejected(self):
        for value in ("", "unknown", "2026-11-29"):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    replace(
                        self.event,
                        occurred_at=value,
                    )

    def test_invalid_observation_time_rejected(self):
        with self.assertRaises(ValueError):
            replace(
                self.observation,
                observed_at="",
            )

    def test_invalid_evidence_time_rejected(self):
        with self.assertRaises(ValueError):
            replace(
                self.evidence,
                captured_at="",
            )

    def test_known_timestamp_preserved(self):
        event = replace(
            self.event,
            event_id="event-2",
            sequence=2,
            event_type=EventType.POKEMON_OBSERVED,
            occurred_at=TIME,
            target_id="own-1",
            payload={
                "side": "OWN",
                "species": "Garchomp",
            },
        )

        self.store.save_event(event)

        state = self.store.get_state(
            self.battle.battle_id
        )

        self.assertEqual(state.last_event_at, TIME)
        self.assertIsNone(state.started_at)


if __name__ == "__main__":
    unittest.main()
