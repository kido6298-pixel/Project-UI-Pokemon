import sqlite3
from contextlib import closing
from datetime import datetime, timezone

from dolphin_adapter.action_ledger import decision_id


def require(condition,message):
    if not condition:
        raise RuntimeError(message)


def now():
    return datetime.now(timezone.utc).isoformat()


def reserve_confirmation(
    path,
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
        "Live verifier required"
    )

    require(
        session["execution_authorized"] is False
        and decision["execution_authorized"] is False
        and decision["decision"]["executionAuthorized"] is False,
        "Invalid stored authorization"
    )

    require(
        decision["session"] == session
        and session["forced_switch"] is True
        and decision["unanimous"] is True
        and decision["decision"]["approved"] is True,
        "Invalid decision"
    )

    require(
        decision["decision"]["action"] == "switch 2"
        and decision["decision"]["chosen"]["action"] == "switch 2"
        and decision["decision"]["chosen"]["name"] == "Bronzong",
        "Invalid target"
    )

    key = decision_id(session,decision)
    prior = session["previous_decision_id"]

    require(
        key == authorized_decision_id,
        "Decision ID mismatch"
    )

    require(path.is_file(),"Ledger missing")

    with closing(sqlite3.connect(
        path,timeout=10
    )) as db:
        db.execute("PRAGMA synchronous=FULL")

        with db:
            db.execute("BEGIN IMMEDIATE")

            pending = db.execute(
                "SELECT decision_id,state,action,move,note "
                "FROM actions WHERE state != 'RECONCILED'"
            ).fetchall()

            require(
                pending == [(
                    key,
                    "SUBMITTED",
                    "switch 2",
                    "Bronzong",
                    "Forced switch first A input completed; result pending"
                )],
                "Unexpected pending action"
            )

            previous = db.execute(
                "SELECT state,action,move FROM actions "
                "WHERE decision_id=?",
                (prior,)
            ).fetchone()

            require(
                previous == (
                    "RECONCILED","move 3","Outrage"
                ),
                "Previous action not reconciled"
            )

            require(
                verify_live() is True,
                "Live verification failed"
            )

            updated = db.execute(
                "UPDATE actions "
                "SET state=?,updated_at=?,note=? "
                "WHERE decision_id=? AND state='SUBMITTED'",
                (
                    "CONFIRM_RESERVED",
                    now(),
                    "Second A input reserved",
                    key
                )
            )

            require(
                updated.rowcount == 1,
                "Confirmation reservation failed"
            )

    return key


def finish_confirmation(path,key,state):
    require(
        state in ("CONFIRM_SUBMITTED","UNCERTAIN"),
        "Invalid completion state"
    )

    require(path.is_file(),"Ledger missing")

    note = (
        "Second A input completed; battle result pending"
        if state == "CONFIRM_SUBMITTED"
        else "Confirmation interrupted; manual review required"
    )

    with closing(sqlite3.connect(
        path,timeout=10
    )) as db:
        db.execute("PRAGMA synchronous=FULL")

        with db:
            db.execute("BEGIN IMMEDIATE")

            updated = db.execute(
                "UPDATE actions "
                "SET state=?,updated_at=?,note=? "
                "WHERE decision_id=? "
                "AND state='CONFIRM_RESERVED'",
                (state,now(),note,key)
            )

            require(
                updated.rowcount == 1,
                "Invalid confirmation transition"
            )
