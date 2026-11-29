import unittest

from battle_information.schema import (
    ActionVerification,
    BattleEvent,
    Certainty,
    EventType,
    HPKind,
    HPObservation,
    PokemonIdentity,
    PPObservation,
    Provenance,
    Side,
    Source,
    StatusObservation,
)


class SchemaTests(unittest.TestCase):

    def setUp(self):
        self.observed = Provenance(
            Source.DOLPHIN,
            Certainty.OBSERVED,
            ("frame-001",)
        )
        self.unknown = Provenance(
            Source.DOLPHIN,
            Certainty.UNKNOWN
        )

    def test_exact_hp(self):
        hp = HPObservation(
            HPKind.EXACT,
            self.observed,
            current=46,
            maximum=207
        )
        self.assertEqual(hp.current, 46)

    def test_fractional_enemy_hp(self):
        hp = HPObservation(
            HPKind.PERCENT,
            self.observed,
            percent=31.72
        )
        self.assertEqual(hp.percent, 31.72)
        self.assertIsNone(hp.current)

    def test_hp_range(self):
        hp = HPObservation(
            HPKind.RANGE,
            self.observed,
            lower_percent=1,
            upper_percent=15
        )
        self.assertIsNone(hp.percent)

    def test_unknown_hp(self):
        hp = HPObservation(
            HPKind.UNKNOWN,
            self.unknown
        )
        self.assertIsNone(hp.current)

    def test_invalid_exact_hp(self):
        with self.assertRaises(ValueError):
            HPObservation(
                HPKind.EXACT,
                self.observed,
                current=208,
                maximum=207
            )

    def test_invalid_percent(self):
        for value in (-1, 101, float("nan"), True):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    HPObservation(
                        HPKind.PERCENT,
                        self.observed,
                        percent=value
                    )

    def test_reversed_range(self):
        with self.assertRaises(ValueError):
            HPObservation(
                HPKind.RANGE,
                self.observed,
                lower_percent=80,
                upper_percent=20
            )

    def test_mixed_hp_rejected(self):
        with self.assertRaises(ValueError):
            HPObservation(
                HPKind.PERCENT,
                self.observed,
                current=50,
                percent=50
            )

    def test_unknown_hp_with_value_rejected(self):
        with self.assertRaises(ValueError):
            HPObservation(
                HPKind.UNKNOWN,
                self.unknown,
                percent=0
            )

    def test_identity_not_species(self):
        first = PokemonIdentity(
            "own-001", Side.OWN, "Bronzong", 1
        )
        second = PokemonIdentity(
            "enemy-001", Side.ENEMY, "Bronzong"
        )
        self.assertNotEqual(
            first.pokemon_id, second.pokemon_id
        )

    def test_invalid_slot(self):
        with self.assertRaises(ValueError):
            PokemonIdentity(
                "own-001", Side.OWN, "Bronzong", 7
            )

    def test_known_pp(self):
        pp = PPObservation(
            "own-003", "Crunch",
            self.observed, 23, 24
        )
        self.assertEqual(pp.current, 23)

    def test_unknown_pp(self):
        pp = PPObservation(
            "own-003", "Crunch", self.unknown
        )
        self.assertIsNone(pp.current)

    def test_invalid_pp(self):
        with self.assertRaises(ValueError):
            PPObservation(
                "own-003", "Crunch",
                self.observed, 25, 24
            )

    def test_status_unknown_vs_none(self):
        unknown = StatusObservation(
            "own-003", None, self.unknown
        )
        healthy = StatusObservation(
            "own-003", "none", self.observed
        )
        self.assertNotEqual(
            unknown.status, healthy.status
        )

    def test_burn(self):
        status = StatusObservation(
            "enemy-003", "brn", self.observed
        )
        self.assertEqual(status.status, "brn")

    def test_unknown_status_not_healthy(self):
        with self.assertRaises(ValueError):
            StatusObservation(
                "own-003", "none", self.unknown
            )

    def test_submission_not_execution(self):
        action = ActionVerification(
            input_submitted=True,
            move_executed=False
        )
        self.assertIsNone(
            action.pp_consumption_verified
        )

    def test_unexecuted_effect_rejected(self):
        with self.assertRaises(ValueError):
            ActionVerification(
                move_executed=False,
                move_effect_verified=True
            )

    def test_confirmed_requires_evidence(self):
        with self.assertRaises(ValueError):
            Provenance(
                Source.MANUAL,
                Certainty.CONFIRMED
            )

    def test_inference_not_confirmed(self):
        with self.assertRaises(ValueError):
            Provenance(
                Source.INFERENCE,
                Certainty.CONFIRMED,
                ("evidence-001",)
            )

    def test_sequence_not_turn(self):
        event = BattleEvent(
            "event-009",
            "battle-001",
            9,
            EventType.ACTION_RECONCILED,
            "2026-11-29T09:00:00+09:00",
            self.observed
        )
        self.assertEqual(event.sequence, 9)
        self.assertIsNone(event.turn)

    def test_invalid_sequence(self):
        with self.assertRaises(ValueError):
            BattleEvent(
                "event-001",
                "battle-001",
                0,
                EventType.BATTLE_STARTED,
                "2026-11-29T09:00:00+09:00",
                self.observed
            )

    def test_timestamp_requires_timezone(self):
        with self.assertRaises(ValueError):
            BattleEvent(
                "event-001",
                "battle-001",
                1,
                EventType.BATTLE_STARTED,
                "2026-11-29T09:00:00",
                self.observed
            )


if __name__ == "__main__":
    unittest.main()
