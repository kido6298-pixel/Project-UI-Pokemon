import sqlite3
from contextlib import closing
from datetime import datetime, timezone

from dolphin_adapter.action_ledger import (
    decision_id,
    observation_id
)


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def reserve_forced_switch(
    ledger_path,
    session,
    decision,
    *,
    verify_live,
    authorized_decision_id=None,
    execution_authorized=False
):
    require(
        execution_authorized is True,
        "Authorization required"
    )

    require(
        callable(verify_live),
        "Live verification required"
    )

    require(
        decision["session"] == session,
        "Session mismatch"
    )

    require(
        session["execution_authorized"] is False
        and decision["execution_authorized"] is False
        and decision["decision"]["executionAuthorized"] is False,
        "Invalid stored authorization"
    )

    require(
        session["forced_switch"] is True
        and decision["unanimous"] is True
        and decision["decision"]["approved"] is True,
        "Decision not approved"
    )

    require(
        session["active"] == "Garchomp"
        and session["party"]["Garchomp"]["fainted"] is True
        and session["party"]["Garchomp"]["current_hp"] == 0,
        "Active Pokemon not verified fainted"
    )

    require(
        session["available_slots"] == [2,3]
        and session["legal_actions"] == ["switch 2","switch 3"],
        "Invalid legal actions"
    )

    action = decision["decision"]["action"]
    chosen = decision["decision"]["chosen"]

    require(
        action == "switch 2"
        and chosen["action"] == action
        and chosen["name"] == "Bronzong",
        "Unexpected target"
    )

    member = session["party"]["Bronzong"]

    require(
        member["slot"] == 2
        and member["fainted"] is False
        and member["current_hp"] == 174
        and member["max_hp"] == 174,
        "Target unavailable"
    )

    key = decision_id(session, decision)
    obs = observation_id(session)
    prior = session["previous_decision_id"]

    require(
        key == authorized_decision_id and key != prior,
        "Decision ID mismatch"
    )

    require(
        ledger_path.is_file(),
        "Ledger missing"
    )

    with closing(sqlite3.connect(
        ledger_path, timeout=10
    )) as db:
        db.execute("PRAGMA synchronous=FULL")

        with db:
            db.execute("BEGIN IMMEDIATE")

            pending = db.execute(
                "SELECT decision_id,state,action,move "
                "FROM actions WHERE state != 'RECONCILED'"
            ).fetchall()

            require(
                pending == [
                    (prior,"SUBMITTED","move 3","Outrage")
                ],
                "Unexpected pending action"
            )

            require(
                verify_live() is True,
                "Live verification failed"
            )

            timestamp = datetime.now(
                timezone.utc
            ).isoformat()

            updated = db.execute(
                "UPDATE actions SET state=?,updated_at=?,note=? "
                "WHERE decision_id=? AND state='SUBMITTED'",
                (
                    "RECONCILED",
                    timestamp,
                    "Forced switch observed; move effect unknown",
                    prior
                )
            )

            require(
                updated.rowcount == 1,
                "Reconciliation failed"
            )

            db.execute(
                "INSERT INTO actions "
                "(decision_id,observation_id,state,action,move,"
                "reserved_at,updated_at,note) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (
                    key,obs,"RESERVED",action,chosen["name"],
                    timestamp,timestamp,
                    "Forced switch reserved"
                )
            )

    return key
