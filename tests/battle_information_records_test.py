import unittest

from battle_information.schema import (
    BattleEvent,
    BattleStatus,
    Certainty,
    EventType,
    Outcome,
    Provenance,
    Source,
)

from battle_information.records import (
    BattleRecord,
    EvidenceRecord,
    ObservationRecord,
)

from battle_information.serialization import (
    canonical_json,
    content_hash,
)

from battle_information.events import validate_event


TIME = "2026-11-29T09:00:00+09:00"
END = "2026-11-29T10:00:00+09:00"

OBSERVED = Provenance(
    Source.DOLPHIN,
    Certainty.OBSERVED,
    ("frame-001",)
)

CONFIRMED = Provenance(
    Source.MANUAL,
    Certainty.CONFIRMED,
    ("frame-001",)
)


class RecordTests(unittest.TestCase):

    def test_create_battle(self):
        record = BattleRecord(
            "battle-001", Source.DOLPHIN, TIME
        )
        self.assertEqual(record.generation, 4)
        self.assertEqual(record.selected_size, 3)

    def test_completed_loss(self):
        record = BattleRecord(
            "battle-001", Source.DOLPHIN, TIME,
            status=BattleStatus.FINISHED,
            outcome=Outcome.LOSS,
            finished_at=END,
            outcome_provenance=CONFIRMED,
        )
        self.assertEqual(record.outcome, Outcome.LOSS)

    def test_finished_unknown_result(self):
        record = BattleRecord(
            "battle-001", Source.DOLPHIN, TIME,
            status=BattleStatus.FINISHED,
            finished_at=END,
        )
        self.assertEqual(record.outcome, Outcome.UNKNOWN)

    def test_unconfirmed_outcome_rejected(self):
        with self.assertRaises(ValueError):
            BattleRecord(
                "battle-001", Source.DOLPHIN, TIME,
                status=BattleStatus.FINISHED,
                outcome=Outcome.LOSS,
                finished_at=END,
                outcome_provenance=OBSERVED,
            )

    def test_active_loss_rejected(self):
        with self.assertRaises(ValueError):
            BattleRecord(
                "battle-001", Source.DOLPHIN, TIME,
                status=BattleStatus.ACTIVE,
                outcome=Outcome.LOSS,
            )

    def test_invalid_finish_time(self):
        with self.assertRaises(ValueError):
            BattleRecord(
                "battle-001", Source.DOLPHIN, END,
                status=BattleStatus.FINISHED,
                finished_at=TIME,
            )

    def test_file_evidence(self):
        evidence = EvidenceRecord(
            "frame-001", "battle-001",
            Source.DOLPHIN, TIME, "image",
            relative_path="data/dolphin/live/frame.png",
            sha256="A" * 64,
        )
        self.assertEqual(evidence.sha256, "a" * 64)

    def test_manual_evidence(self):
        EvidenceRecord(
            "manual-001", "battle-001",
            Source.MANUAL, TIME, "manual",
            description="Quick Claw activation observed",
        )

    def test_unsafe_paths(self):
        for path in (
            "../frame.png",
            "/frame.png",
            "C:/frame.png",
            ".",
        ):
            with self.subTest(path=path):
                with self.assertRaises(ValueError):
                    EvidenceRecord(
                        "frame-001", "battle-001",
                        Source.DOLPHIN, TIME, "image",
                        relative_path=path,
                        sha256="a" * 64,
                    )

    def test_invalid_hash(self):
        with self.assertRaises(ValueError):
            EvidenceRecord(
                "frame-001", "battle-001",
                Source.DOLPHIN, TIME, "image",
                relative_path="frame.png",
                sha256="invalid",
            )

    def test_observation(self):
        observation = ObservationRecord(
            "obs-001", "battle-001",
            TIME, OBSERVED, "hp",
            {"percent": 31.72},
            "enemy-001",
        )
        self.assertEqual(
            observation.payload["percent"], 31.72
        )

    def test_canonical_key_order(self):
        self.assertEqual(
            canonical_json({"b": 2, "a": 1}),
            canonical_json({"a": 1, "b": 2}),
        )

    def test_identical_content_hash(self):
        self.assertEqual(
            content_hash({"a": 1, "b": 2}),
            content_hash({"b": 2, "a": 1}),
        )

    def test_changed_content_hash(self):
        self.assertNotEqual(
            content_hash({"hp": 31.72}),
            content_hash({"hp": 32.72}),
        )

    def test_nan_rejected(self):
        with self.assertRaises(ValueError):
            canonical_json({"hp": float("nan")})

    def test_non_string_key_rejected(self):
        with self.assertRaises(ValueError):
            canonical_json({1: "invalid"})

    def test_record_serialization(self):
        record = BattleRecord(
            "battle-001", Source.DOLPHIN, TIME
        )
        self.assertIn(
            '"source":"DOLPHIN"',
            canonical_json(record)
        )

    def event(self, kind, payload, provenance=OBSERVED):
        return BattleEvent(
            "event-001",
            "battle-001",
            1,
            kind,
            TIME,
            provenance,
            actor_id="own-001",
            target_id="enemy-001",
            payload=payload,
        )

    def test_hp_event(self):
        validate_event(self.event(
            EventType.HP_OBSERVED,
            {"kind": "PERCENT", "percent": 31.72}
        ))

    def test_invalid_hp_event(self):
        with self.assertRaises(ValueError):
            validate_event(self.event(
                EventType.HP_OBSERVED,
                {"kind": "PERCENT", "percent": 110}
            ))

    def test_pp_event(self):
        validate_event(self.event(
            EventType.PP_OBSERVED,
            {"move": "Crunch", "current": 23, "maximum": 24}
        ))

    def test_status_event(self):
        validate_event(self.event(
            EventType.STATUS_OBSERVED,
            {"status": "brn"}
        ))

    def test_loss_event(self):
        validate_event(self.event(
            EventType.BATTLE_ENDED,
            {"outcome": "LOSS"},
            CONFIRMED
        ))

    def test_unconfirmed_loss_event(self):
        with self.assertRaises(ValueError):
            validate_event(self.event(
                EventType.BATTLE_ENDED,
                {"outcome": "LOSS"}
            ))

    def test_reconciled_not_executed(self):
        validate_event(self.event(
            EventType.ACTION_RECONCILED,
            {
                "decision_id": "decision-009",
                "action": "move 2",
                "verification": {
                    "input_submitted": True,
                    "move_executed": False,
                    "pp_consumption_verified": None,
                }
            }
        ))

    def test_quick_claw_event(self):
        validate_event(self.event(
            EventType.ITEM_ACTIVATED,
            {"item": "Quick Claw"},
            CONFIRMED
        ))

    def test_unsupported_event_rejected(self):
        with self.assertRaises(ValueError):
            validate_event(self.event(
                EventType.DAMAGE,
                {"damage": 50}
            ))


if __name__ == "__main__":
    unittest.main()
