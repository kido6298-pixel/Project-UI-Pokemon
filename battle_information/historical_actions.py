"""Read-only conversion of completed historical action records."""

import sqlite3
from contextlib import closing
from pathlib import Path

from .records import ObservationRecord
from .schema import Source, Certainty, Provenance, require
from .schema import validate_timestamp


REQUIRED_COLUMNS = {
    "decision_id",
    "observation_id",
    "state",
    "action",
    "move",
    "reserved_at",
    "updated_at",
    "note",
}


def read_action_ledger(path):
    path = Path(path).resolve()

    for suffix in ("-wal", "-shm", "-journal"):
        require(
            not Path(str(path) + suffix).exists(),
            "Unexpected ledger sidecar",
        )

    with closing(sqlite3.connect(
        path.as_uri() + "?mode=ro",
        uri=True,
    )) as db:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA query_only = ON")
        db.execute("BEGIN")

        tables = db.execute(
            "SELECT name FROM sqlite_master "
            "WHERE type='table' "
            "AND name NOT LIKE 'sqlite_%'"
        ).fetchall()

        candidates = []

        for table in tables:
            quoted = '"' + table[0].replace('"', '""') + '"'

            columns = {
                row[1]
                for row in db.execute(
                    f"PRAGMA table_info({quoted})"
                )
            }

            if REQUIRED_COLUMNS.issubset(columns):
                candidates.append(quoted)

        require(
            len(candidates) == 1,
            "Unexpected action ledger schema",
        )

        rows = tuple(
            dict(row)
            for row in db.execute(
                f"SELECT * FROM {candidates[0]}"
            )
        )

        db.rollback()

    return rows


def build_action_observations(
    battle_id,
    completed,
    ledger_rows,
    evidence_ids,
):
    require(
        completed["battle_finished"] is True,
        "Battle is not completed",
    )

    require(
        completed["pending_actions"] == 0,
        "Pending actions remain",
    )

    history = completed["action_history"]
    rows = tuple(ledger_rows)

    indexed = {
        row["decision_id"]: row
        for row in rows
    }

    require(
        len(rows) == len(indexed)
        == len(history)
        == completed["reconciled_actions"],
        "Action count mismatch",
    )

    require(
        len({x["decision_id"] for x in history})
        == len(history),
        "Duplicate historical action",
    )

    provenance = Provenance(
        Source.ACTION_LEDGER,
        Certainty.CONFIRMED,
        tuple(evidence_ids),
    )

    result = []

    for index, entry in enumerate(history, 1):
        decision_id = entry["decision_id"]

        require(
            decision_id in indexed,
            "Missing ledger action",
        )

        row = indexed[decision_id]

        for key in ("state", "action", "move", "note"):
            require(
                row[key] == entry[key],
                f"Action mismatch: {key}",
            )

        require(
            row["state"] == "RECONCILED",
            "Action is not reconciled",
        )

        for key in ("reserved_at", "updated_at"):
            if row[key] is not None:
                validate_timestamp(row[key])

        verification = {
            "input_submitted": None,
            "move_executed": None,
            "pp_consumption_verified": None,
            "move_effect_verified": None,
        }

        final_action = None

        if index == len(history):
            final_action = completed["last_action"]

            for key in ("action", "move"):
                require(
                    final_action[key] == row[key],
                    "Final action mismatch",
                )

            require(
                final_action["ledger_state"] == row["state"],
                "Final ledger state mismatch",
            )

            for key in verification:
                value = final_action.get(key)

                require(
                    value is None or type(value) is bool,
                    "Invalid verification value",
                )

                if key in (
                    "pp_consumption_verified",
                    "move_effect_verified",
                ):
                    verification[key] = (
                        True if value is True else None
                    )
                else:
                    verification[key] = value

        result.append(ObservationRecord(
            observation_id="historical-action-" + decision_id,
            battle_id=battle_id,
            observed_at=None,
            provenance=provenance,
            kind="historical_action",
            payload={
                "operation_index": index,
                "turn": None,
                "decision_id": decision_id,
                "source_observation_id": row["observation_id"],
                "action": row["action"],
                "move": row["move"],
                "ledger_state": row["state"],
                "ledger_reserved_at": row["reserved_at"],
                "ledger_updated_at": row["updated_at"],
                "verification": verification,
                "source_note": row["note"],
                "source_final_action": final_action,
                "historical_only": True,
                "execution_authorized": False,
                "ready_for_execution": False,
                "ready_for_ai": False,
            },
        ))

    return tuple(result)
