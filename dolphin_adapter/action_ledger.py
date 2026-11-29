import json
import hashlib
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from datetime import datetime, timezone


def now():
    return datetime.now(timezone.utc).isoformat()


def decision_id(session, decision):
    if session != decision["session"]:
        raise ValueError("Session mismatch")

    chosen = decision["decision"]

    if chosen["approved"] is not True:
        raise ValueError("AI decision not approved")

    if chosen["action"] != chosen["chosen"]["action"]:
        raise ValueError("Action mismatch")

    payload = {
        "session": session,
        "action": chosen["action"],
        "move": chosen["chosen"]["name"]
    }

    encoded = json.dumps(
        payload,
        sort_keys=True,
        ensure_ascii=False,
        separators=(",", ":")
    ).encode("utf-8")

    return hashlib.sha256(encoded).hexdigest()


def observation_id(session):
    payload = {
        "active": session["active"],
        "observation_count": session["observation_count"],
        "history": session["history"]
    }

    encoded = json.dumps(
        payload,
        sort_keys=True,
        ensure_ascii=False,
        separators=(",", ":")
    ).encode("utf-8")

    return hashlib.sha256(encoded).hexdigest()


class ActionLedger:

    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(
            parents=True,
            exist_ok=True
        )

        with self.connect() as db:
            db.execute("""
                CREATE TABLE IF NOT EXISTS actions (
                    decision_id TEXT PRIMARY KEY,
                    observation_id TEXT NOT NULL UNIQUE,
                    state TEXT NOT NULL,
                    action TEXT NOT NULL,
                    move TEXT NOT NULL,
                    reserved_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    note TEXT
                )
            """)

    @contextmanager
    def connect(self):
        db = sqlite3.connect(
            self.path,
            timeout=5
        )

        try:
            db.execute("PRAGMA synchronous=FULL")

            with db:
                yield db

        finally:
            db.close()

    def state(self, key):
        with self.connect() as db:
            row = db.execute(
                "SELECT state FROM actions "
                "WHERE decision_id = ?",
                (key,)
            ).fetchone()

        return row[0] if row else "READY"

    def reserve(
        self,
        session,
        decision,
        *,
        execution_authorized=False
    ):
        if execution_authorized is not True:
            raise PermissionError(
                "Execution not authorized"
            )

        key = decision_id(session, decision)
        observation = observation_id(session)
        chosen = decision["decision"]
        timestamp = now()

        try:
            with self.connect() as db:
                db.execute("""
                    INSERT INTO actions (
                        decision_id,
                        observation_id,
                        state,
                        action,
                        move,
                        reserved_at,
                        updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                """, (
                    key,
                    observation,
                    "RESERVED",
                    chosen["action"],
                    chosen["chosen"]["name"],
                    timestamp,
                    timestamp
                ))

        except sqlite3.IntegrityError as exc:
            raise RuntimeError(
                "Decision already reserved or executed"
            ) from exc

        return key

    def finish(self, key, state, note=None):
        if state not in (
            "SUBMITTED",
            "UNCERTAIN"
        ):
            raise ValueError("Invalid final state")

        with self.connect() as db:
            cursor = db.execute("""
                UPDATE actions
                SET state = ?,
                    updated_at = ?,
                    note = ?
                WHERE decision_id = ?
                AND state = 'RESERVED'
            """, (
                state,
                now(),
                note,
                key
            ))

            if cursor.rowcount != 1:
                raise RuntimeError(
                    "Invalid action state transition"
                )
