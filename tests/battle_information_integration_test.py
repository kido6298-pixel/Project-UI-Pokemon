import unittest

from battle_information.schema import (
    BattleEvent,
    BattleStatus,
    Outcome,
    EventType,
    Provenance,
    Source,
    Certainty,
)

from battle_information.reducer import (
    create_state,
    reduce_event,
    replay,
)

from battle_information.serialization import (
    canonical_json,
    content_hash,
)


TIME = "2026-11-29T09:00:00+09:00"

OBSERVED = Provenance(
    Source.DOLPHIN,
    Certainty.OBSERVED,
    ("synthetic-frame",)
)

CONFIRMED = Provenance(
    Source.MANUAL,
    Certainty.CONFIRMED,
    ("synthetic-confirmation",)
)


def synthetic_battle():
    events = []

    def add(
        kind, payload=None, actor=None,
        target=None, confirmed=False
    ):
        sequence = len(events) + 1

        events.append(BattleEvent(
            event_id=f"event-{sequence:03}",
            battle_id="synthetic-battle-001",
            sequence=sequence,
            event_type=kind,
            occurred_at=TIME,
            provenance=(
                CONFIRMED if confirmed else OBSERVED
            ),
            actor_id=actor,
            target_id=target,
            payload=payload or {},
        ))

    add(EventType.BATTLE_STARTED)

    for pokemon_id, side, species in (
        ("own-001", "OWN", "Garchomp"),
        ("own-002", "OWN", "Bronzong"),
        ("own-003", "OWN", "Tyranitar"),
        ("enemy-001", "ENEMY", "Suicune"),
        ("enemy-002", "ENEMY", "Bronzong"),
    ):
        add(
            EventType.POKEMON_OBSERVED,
            {"side": side, "species": species},
            target=pokemon_id,
        )

    add(EventType.ENTER_FIELD, target="own-001")
    add(EventType.ENTER_FIELD, target="enemy-001")

    add(
        EventType.HP_OBSERVED,
        {"kind": "EXACT", "current": 0, "maximum": 183},
        target="own-001"
    )

    add(
        EventType.FAINT,
        target="own-001",
        confirmed=True
    )

    add(EventType.ENTER_FIELD, target="own-002")

    add(
        EventType.PP_OBSERVED,
        {"move": "Earthquake", "current": 16, "maximum": 16},
        target="own-002"
    )

    add(
        EventType.MOVE_EXECUTED,
        {"move": "Earthquake", "executed": True},
        actor="own-002",
        target="enemy-001"
    )

    add(
        EventType.PP_OBSERVED,
        {"move": "Earthquake", "current": 15, "maximum": 16},
        target="own-002"
    )

    add(
        EventType.HP_OBSERVED,
        {"kind": "PERCENT", "percent": 42.5},
        target="enemy-001"
    )

    add(
        EventType.SWITCH,
        actor="enemy-001",
        target="enemy-002"
    )

    add(
        EventType.FAINT,
        target="own-002",
        confirmed=True
    )

    add(EventType.ENTER_FIELD, target="own-003")

    add(
        EventType.MOVE_EXECUTED,
        {"move": "Fire Punch", "executed": True},
        actor="own-003",
        target="enemy-002"
    )

    add(
        EventType.STATUS_OBSERVED,
        {"status": "brn"},
        target="enemy-002"
    )

    add(
        EventType.HP_OBSERVED,
        {"kind": "PERCENT", "percent": 31.72},
        target="enemy-002"
    )

    add(
        EventType.HP_OBSERVED,
        {"kind": "EXACT", "current": 46, "maximum": 207},
        target="own-003"
    )

    action = {
        "decision_id": "decision-final",
        "action": "move 2",
    }

    add(
        EventType.ACTION_SELECTED,
        action,
        actor="own-003"
    )

    add(
        EventType.ACTION_SUBMITTED,
        {
            **action,
            "verification": {
                "input_submitted": True
            },
        },
        actor="own-003"
    )

    add(
        EventType.ITEM_ACTIVATED,
        {"item": "Quick Claw"},
        target="enemy-002",
        confirmed=True
    )

    add(
        EventType.MOVE_EXECUTED,
        {"move": "Gyro Ball", "executed": True},
        actor="enemy-002",
        target="own-003",
        confirmed=True
    )

    add(
        EventType.FAINT,
        target="own-003",
        confirmed=True
    )

    add(
        EventType.ACTION_RECONCILED,
        {
            **action,
            "verification": {
                "input_submitted": True,
                "move_executed": False,
                "pp_consumption_verified": None,
                "move_effect_verified": None,
            },
        },
        actor="own-003"
    )

    add(
        EventType.BATTLE_ENDED,
        {"outcome": "LOSS"},
        confirmed=True
    )

    return events


class IntegrationTests(unittest.TestCase):

    def setUp(self):
        self.events = synthetic_battle()
        self.state = replay(
            "synthetic-battle-001",
            self.events
        )

    def test_complete_battle(self):
        self.assertEqual(
            self.state.status, BattleStatus.FINISHED
        )
        self.assertEqual(
            self.state.outcome, Outcome.LOSS
        )
        self.assertEqual(
            self.state.last_sequence, len(self.events)
        )

    def test_individual_identity(self):
        self.assertEqual(len(self.state.pokemon), 5)

        self.assertEqual(
            self.state.pokemon["own-002"]["species"],
            self.state.pokemon["enemy-002"]["species"]
        )

        self.assertNotEqual(
            self.state.pokemon["own-002"]["pokemon_id"],
            self.state.pokemon["enemy-002"]["pokemon_id"]
        )

    def test_previous_enemy_preserved(self):
        member = self.state.pokemon["enemy-001"]

        self.assertEqual(
            member["hp"]["value"]["percent"], 42.5
        )
        self.assertFalse(member["hp_fresh"])

    def test_final_enemy_information(self):
        member = self.state.pokemon["enemy-002"]

        self.assertEqual(
            member["hp"]["value"]["percent"], 31.72
        )
        self.assertEqual(
            member["status"]["value"], "brn"
        )
        self.assertEqual(
            member["item"]["value"], "Quick Claw"
        )
        self.assertIn("Gyro Ball", member["known_moves"])

    def test_previous_pp_preserved(self):
        member = self.state.pokemon["own-002"]

        self.assertEqual(
            member["pp"]["Earthquake"]["value"]["current"],
            15
        )
        self.assertFalse(
            member["pp_fresh"]["Earthquake"]
        )

    def test_all_own_members_fainted(self):
        for pokemon_id in (
            "own-001", "own-002", "own-003"
        ):
            self.assertTrue(
                self.state.pokemon[pokemon_id]
                ["fainted"]["value"]
            )

        self.assertNotIn("OWN", self.state.active)

    def test_unexecuted_action_not_learned(self):
        record = self.state.actions["decision-final"]

        self.assertEqual(
            record["stage"], "ACTION_RECONCILED"
        )
        self.assertEqual(len(record["history"]), 3)

        self.assertEqual(
            tuple(
                self.state.pokemon["own-003"]["known_moves"]
            ),
            ("Fire Punch",)
        )

    def test_item_activation_preserved(self):
        self.assertEqual(
            len(self.state.item_activation_history), 1
        )

        self.assertEqual(
            self.state.item_activation_history[0]
            ["value"]["item"],
            "Quick Claw"
        )

    def test_duplicate_replay_is_noop(self):
        state = self.state

        for event in self.events:
            state = reduce_event(state, event)

        self.assertIs(state, self.state)

    def test_incremental_replay_matches(self):
        state = create_state("synthetic-battle-001")

        for event in self.events:
            state = reduce_event(state, event)

        self.assertEqual(
            content_hash(state),
            content_hash(self.state)
        )

    def test_canonical_replay_matches(self):
        second = replay(
            "synthetic-battle-001",
            self.events
        )

        self.assertEqual(
            canonical_json(second),
            canonical_json(self.state)
        )

    def test_finished_battle_rejects_new_event(self):
        event = BattleEvent(
            "event-after-end",
            "synthetic-battle-001",
            len(self.events) + 1,
            EventType.BATTLE_STARTED,
            TIME,
            OBSERVED,
        )

        with self.assertRaises(ValueError):
            reduce_event(self.state, event)


if __name__ == "__main__":
    unittest.main()
