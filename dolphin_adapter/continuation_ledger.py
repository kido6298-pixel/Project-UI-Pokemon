from pathlib import Path
from contextlib import closing
from datetime import datetime, timezone
import sqlite3

from dolphin_adapter.action_ledger import (
    decision_id, observation_id
)


def reserve_continuation(
    ledger_path,
    session,
    decision,
    *,
    verify_live,
    authorized_decision_id=None,
    execution_authorized=False
):
    if execution_authorized is not True:
        raise RuntimeError("Authorization required")

    if not callable(verify_live):
        raise RuntimeError("Live verifier required")

    if session.get("execution_authorized") is not False:
        raise RuntimeError("Invalid session authorization")

    if decision.get("execution_authorized") is not False:
        raise RuntimeError("Invalid decision authorization")

    if decision.get("ready_for_execution") is not False:
        raise RuntimeError("Unexpected execution state")

    if decision["decision"].get(
        "executionAuthorized"
    ) is not False:
        raise RuntimeError("Invalid nested authorization")

    if decision.get("session") != session:
        raise RuntimeError("Session mismatch")

    if session.get("mode") != "continuation_read_only":
        raise RuntimeError("Invalid session mode")

    if session.get("forced_switch") is not False:
        raise RuntimeError("Forced switch unsupported")

    if session.get("active") != "Bronzong":
        raise RuntimeError("Unexpected active Pokemon")

    if session["previous_action"] != {
        "action":"switch 2",
        "name":"Bronzong",
        "ledger_state":"CONFIRM_SUBMITTED",
        "switch_verified":True
    }:
        raise RuntimeError("Previous switch not verified")

    if decision.get("unanimous") is not True:
        raise RuntimeError("Scenario disagreement")

    if decision["decision"]["action"] != "move 2":
        raise RuntimeError("Unexpected action")

    if decision["decision"]["chosen"]["name"] != "Earthquake":
        raise RuntimeError("Unexpected move")

    if decision.get("move_slot") != 2:
        raise RuntimeError("Invalid move slot")

    if decision.get("expected_pp") != 16:
        raise RuntimeError("Invalid expected PP")

    key = decision_id(session,decision)
    observation = observation_id(session)

    if key != authorized_decision_id:
        raise RuntimeError("Decision authorization mismatch")

    previous = session["previous_decision_id"]

    if decision.get("previous_decision_id") != previous:
        raise RuntimeError("Previous decision mismatch")

    ledger_path = Path(ledger_path)

    if not ledger_path.is_file():
        raise RuntimeError("Ledger missing")

    with closing(sqlite3.connect(
        ledger_path,timeout=10
    )) as db:
        db.execute("PRAGMA synchronous=FULL")

        with db:
            db.execute("BEGIN IMMEDIATE")

            pending = db.execute(
                "SELECT decision_id,state,action,move "
                "FROM actions "
                "WHERE state != 'RECONCILED'"
            ).fetchall()

            if pending != [(
                previous,
                "CONFIRM_SUBMITTED",
                "switch 2",
                "Bronzong"
            )]:
                raise RuntimeError("Unexpected pending action")

            if verify_live() is not True:
                raise RuntimeError("Live verification failed")

            timestamp = datetime.now(
                timezone.utc
            ).isoformat()

            updated = db.execute(
                "UPDATE actions "
                "SET state=?,updated_at=?,note=? "
                "WHERE decision_id=? AND state=?",
                (
                    "RECONCILED",
                    timestamp,
                    "Switch result verified",
                    previous,
                    "CONFIRM_SUBMITTED"
                )
            )

            if updated.rowcount != 1:
                raise RuntimeError("Switch reconciliation failed")

            db.execute(
                "INSERT INTO actions "
                "(decision_id,observation_id,state,"
                "action,move,reserved_at,updated_at,note) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (
                    key,
                    observation,
                    "RESERVED",
                    "move 2",
                    "Earthquake",
                    timestamp,
                    timestamp,
                    "Continuation attack reserved"
                )
            )

    return key
