import argparse
import sys

from .database_schema import DATABASE_VERSION
from .schema import SCHEMA_VERSION
from .serialization import normalize, canonical_json
from .store import BattleInformationStore


EXPORT_VERSION = 1


def export_battle(path, battle_id):
    store = BattleInformationStore(path)

    with store._transaction() as db:
        battle = store._require_battle(
            db, battle_id
        )

        events = store._read_events(
            db, battle_id
        )

        state = store._replay_state(
            db, battle_id
        )

        evidence_ids = [
            row[0]
            for row in db.execute(
                "SELECT evidence_id FROM evidence "
                "WHERE battle_id = ? "
                "ORDER BY evidence_id",
                (battle_id,),
            )
        ]

        observation_ids = [
            row[0]
            for row in db.execute(
                "SELECT observation_id "
                "FROM observations "
                "WHERE battle_id = ? "
                "ORDER BY observation_id",
                (battle_id,),
            )
        ]

        evidence = [
            store._read_evidence(
                db, battle_id, evidence_id
            )
            for evidence_id in evidence_ids
        ]

        observations = [
            store._read_observation(
                db, battle_id, observation_id
            )
            for observation_id in observation_ids
        ]

        checkpoints = db.execute(
            "SELECT * FROM state_checkpoints "
            "WHERE battle_id = ? "
            "ORDER BY sequence",
            (battle_id,),
        ).fetchall()

        for checkpoint in checkpoints:
            store._validate_checkpoint_row(
                db, checkpoint
            )

        return normalize({
            "export_version": EXPORT_VERSION,
            "database_version": DATABASE_VERSION,
            "schema_version": SCHEMA_VERSION,
            "battle_id": battle_id,
            "battle": battle,
            "state": state,
            "events": events,
            "evidence": evidence,
            "observations": observations,
            "last_sequence": state.last_sequence,
            "checkpoint_count": len(checkpoints),
            "read_only": True,
            "execution_authorized": False,
            "ready_for_execution": False,
            "ready_for_ai": False,
            "export_scope": "diagnostic",
        })


def main():
    parser = argparse.ArgumentParser(
        description="Read-only battle information export"
    )

    parser.add_argument(
        "--database", required=True
    )

    parser.add_argument(
        "--battle-id", required=True
    )

    args = parser.parse_args()

    try:
        result = export_battle(
            args.database,
            args.battle_id,
        )

        sys.stdout.buffer.write(
            canonical_json(result).encode("utf-8")
            + bytes([10])
        )

        return 0

    except Exception as error:
        print(
            type(error).__name__ + ": " + str(error),
            file=sys.stderr,
        )

        return 1


if __name__ == "__main__":
    raise SystemExit(main())
