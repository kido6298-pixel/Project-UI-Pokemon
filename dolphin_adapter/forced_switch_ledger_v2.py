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


def now():
    return datetime.now(timezone.utc).isoformat()


def validate(session, decision, authorized_id):
    require(
        decision["session"] == session,
        "Session mismatch"
    )

    require(
        session["schema_version"] == 2
        and decision["schema_version"] == 2,
        "Unsupported schema"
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
        "Invalid forced switch decision"
    )

    party = session["party"]

    require(len(party) == 3, "Invalid party size")

    require(
        {p["party_slot"] for p in party.values()} == {1,2,3}
        and {p["screen_slot"] for p in party.values()} == {1,2,3},
        "Invalid slot mapping"
    )

    for member in party.values():
        current = member["current_hp"]
        maximum = member["max_hp"]

        require(
            type(current) is int
            and type(maximum) is int
            and 0 <= current <= maximum <= 362
            and maximum > 0
            and member["fainted"] == (current == 0),
            "Invalid member HP"
        )

        require(
            member["available"] == (current > 0),
            "Invalid availability"
        )

    active = party[session["active"]]

    require(
        active["fainted"] is True
        and active["current_hp"] == 0,
        "Active Pokemon not fainted"
    )

    available = sorted(
        p["party_slot"]
        for p in party.values()
        if p["available"] is True
    )

    require(
        available == session["available_slots"]
        and len(available) > 0,
        "Invalid available slots"
    )

    legal = [f"switch {slot}" for slot in available]

    require(
        legal == session["legal_actions"],
        "Invalid legal actions"
    )

    action = decision["decision"]["action"]
    chosen = decision["decision"]["chosen"]
    species = chosen["name"]
    member = party[species]

    require(
        action in legal
        and chosen["action"] == action
        and action == f'switch {member["party_slot"]}'
        and chosen["party_slot"] == member["party_slot"]
        and chosen["screen_slot"] == member["screen_slot"]
        and member["available"] is True
        and member["fainted"] is False
        and member["current_hp"] > 0
        and species != session["active"],
        "Invalid switch target"
    )

    key = decision_id(session, decision)
    prior = session["previous_decision_id"]

    require(
        key == authorized_id and key != prior,
        "Decision ID mismatch"
    )

    previous = session["previous_action"]

    require(
        previous["ledger_state"] == "SUBMITTED"
        and previous["action"] in [
            "move 1", "move 2", "move 3", "move 4"
        ],
        "Invalid previous action"
    )

    return key, prior, action, species


def reserve_forced_switch(
    path, session, decision, *,
    verify_live,
    authorized_decision_id=None,
    execution_authorized=False
):
    require(
        execution_authorized is True,
        "Authorization required"
    )

    require(callable(verify_live), "Live verifier required")
    require(path.is_file(), "Ledger missing")

    key, prior, action, species = validate(
        session, decision, authorized_decision_id
    )

    obs = observation_id(session)
    previous = session["previous_action"]

    with closing(sqlite3.connect(path, timeout=10)) as db:
        db.execute("PRAGMA synchronous=FULL")

        with db:
            db.execute("BEGIN IMMEDIATE")

            pending = db.execute(
                "SELECT decision_id,state,action,move "
                "FROM actions WHERE state != 'RECONCILED'"
            ).fetchall()

            require(
                pending == [(
                    prior,
                    "SUBMITTED",
                    previous["action"],
                    previous["move"]
                )],
                "Unexpected pending action"
            )

            require(
                verify_live() is True,
                "Live verification failed"
            )

            timestamp = now()

            updated = db.execute(
                "UPDATE actions SET state=?,updated_at=?,note=? "
                "WHERE decision_id=? AND state='SUBMITTED'",
                (
                    "RECONCILED",
                    timestamp,
                    "Forced switch observed; PP and move effect unknown",
                    prior
                )
            )

            require(updated.rowcount == 1, "Reconciliation failed")

            db.execute(
                "INSERT INTO actions "
                "(decision_id,observation_id,state,action,move,"
                "reserved_at,updated_at,note) "
                "VALUES (?,?,?,?,?,?,?,?)",
                (
                    key,obs,"RESERVED",action,species,
                    timestamp,timestamp,
                    "Forced switch reserved"
                )
            )

    return key


def reserve_confirmation(
    path, session, decision, *,
    verify_live,
    authorized_decision_id=None,
    execution_authorized=False
):
    require(
        execution_authorized is True,
        "Authorization required"
    )

    require(callable(verify_live), "Live verifier required")
    require(path.is_file(), "Ledger missing")

    key, prior, action, species = validate(
        session, decision, authorized_decision_id
    )

    previous = session["previous_action"]

    with closing(sqlite3.connect(path, timeout=10)) as db:
        db.execute("PRAGMA synchronous=FULL")

        with db:
            db.execute("BEGIN IMMEDIATE")

            pending = db.execute(
                "SELECT decision_id,state,action,move,note "
                "FROM actions WHERE state != 'RECONCILED'"
            ).fetchall()

            require(
                pending == [(
                    key,"SUBMITTED",action,species,
                    "Forced switch first A input completed; result pending"
                )],
                "Unexpected pending action"
            )

            prior_row = db.execute(
                "SELECT state,action,move FROM actions "
                "WHERE decision_id=?",
                (prior,)
            ).fetchone()

            require(
                prior_row == (
                    "RECONCILED",
                    previous["action"],
                    previous["move"]
                ),
                "Previous action not reconciled"
            )

            require(
                verify_live() is True,
                "Live verification failed"
            )

            updated = db.execute(
                "UPDATE actions SET state=?,updated_at=?,note=? "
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


from dolphin_adapter.forced_switch_confirmation_ledger import (
    finish_confirmation
)
