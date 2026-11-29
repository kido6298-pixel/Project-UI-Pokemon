import sqlite3
from contextlib import closing
from pathlib import Path

from .database_schema import (
    APPLICATION_ID,
    DATABASE_VERSION,
    EXPECTED_TABLES,
    SCHEMA_STATEMENTS,
)


DEFAULT_DATABASE_PATH = Path(
    "data/battle_information/battle_information.db"
)


class DatabaseSchemaError(RuntimeError):
    pass


def connect_database(path, *, read_only=False):
    path = Path(path).resolve()

    if read_only:
        db = sqlite3.connect(
            path.as_uri() + "?mode=ro",
            uri=True,
            timeout=10,
            isolation_level=None,
        )
    else:
        db = sqlite3.connect(
            path.as_uri() + "?mode=rw",
            uri=True,
            timeout=10,
            isolation_level=None,
        )

    try:
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        db.execute("PRAGMA busy_timeout = 10000")

        if read_only:
            db.execute("PRAGMA query_only = ON")

        if db.execute(
            "PRAGMA foreign_keys"
        ).fetchone()[0] != 1:
            raise DatabaseSchemaError(
                "Foreign key enforcement unavailable"
            )

        return db

    except BaseException:
        db.close()
        raise


def schema_objects(db):
    return {
        (row[0], row[1])
        for row in db.execute(
            "SELECT type, name FROM sqlite_schema "
            "WHERE name NOT LIKE 'sqlite_%'"
        )
    }


def expected_schema_objects():
    with closing(sqlite3.connect(":memory:")) as db:
        for statement in SCHEMA_STATEMENTS:
            db.execute(statement)

        return schema_objects(db)


def schema_definition(db):
    return tuple(
        tuple(row)
        for row in db.execute(
            "SELECT type, name, tbl_name, sql "
            "FROM sqlite_schema "
            "WHERE name NOT LIKE 'sqlite_%' "
            "ORDER BY type, name"
        )
    )


def expected_schema_definition():
    with closing(sqlite3.connect(":memory:")) as db:
        for statement in SCHEMA_STATEMENTS:
            db.execute(statement)

        return schema_definition(db)


def validate_schema(db):
    application_id = db.execute(
        "PRAGMA application_id"
    ).fetchone()[0]

    version = db.execute(
        "PRAGMA user_version"
    ).fetchone()[0]

    if application_id != APPLICATION_ID:
        raise DatabaseSchemaError(
            "Unexpected database application ID"
        )

    if version != DATABASE_VERSION:
        raise DatabaseSchemaError(
            "Unsupported database version: " + str(version)
        )

    if schema_objects(db) != expected_schema_objects():
        raise DatabaseSchemaError(
            "Unexpected database schema objects"
        )

    if schema_definition(db) != expected_schema_definition():
        raise DatabaseSchemaError(
            "Database schema definition mismatch"
        )

    metadata = dict(
        db.execute(
            "SELECT key, value FROM schema_metadata"
        ).fetchall()
    )

    if metadata != {
        "schema_version": str(DATABASE_VERSION),
        "application": "project_ui_pokemon_battle_information",
    }:
        raise DatabaseSchemaError(
            "Database metadata mismatch"
        )

    tables = {
        row[1]
        for row in db.execute("PRAGMA table_list")
        if row[0] == "main"
        and row[1] in EXPECTED_TABLES
        and row[5] == 1
    }

    if tables != EXPECTED_TABLES:
        raise DatabaseSchemaError(
            "STRICT table validation failed"
        )


def initialize_database(path=DEFAULT_DATABASE_PATH):
    path = Path(path).resolve()
    path.parent.mkdir(parents=True, exist_ok=True)

    with closing(sqlite3.connect(
        path.as_uri() + "?mode=rwc",
        uri=True,
        timeout=10,
        isolation_level=None,
    )) as db:

        db.execute("PRAGMA foreign_keys = ON")
        db.execute("PRAGMA busy_timeout = 10000")

        db.execute("BEGIN IMMEDIATE")

        try:
            application_id = db.execute(
                "PRAGMA application_id"
            ).fetchone()[0]

            version = db.execute(
                "PRAGMA user_version"
            ).fetchone()[0]

            objects = schema_objects(db)

            if (
                application_id == 0
                and version == 0
                and not objects
            ):
                for statement in SCHEMA_STATEMENTS:
                    db.execute(statement)

                db.executemany(
                    "INSERT INTO schema_metadata "
                    "(key, value) VALUES (?, ?)",
                    (
                        (
                            "schema_version",
                            str(DATABASE_VERSION),
                        ),
                        (
                            "application",
                            "project_ui_pokemon_battle_information",
                        ),
                    ),
                )

                db.execute(
                    f"PRAGMA application_id = {APPLICATION_ID}"
                )

                db.execute(
                    f"PRAGMA user_version = {DATABASE_VERSION}"
                )

            validate_schema(db)

            db.execute("COMMIT")

        except BaseException:
            if db.in_transaction:
                db.execute("ROLLBACK")
            raise

    return path


def check_database(path):
    with closing(connect_database(
        path, read_only=True
    )) as db:

        db.execute("BEGIN")

        try:
            validate_schema(db)

            integrity = [
                row[0]
                for row in db.execute(
                    "PRAGMA integrity_check"
                )
            ]

            foreign_key_errors = list(
                db.execute("PRAGMA foreign_key_check")
            )

            if integrity != ["ok"]:
                raise DatabaseSchemaError(
                    "Database integrity check failed"
                )

            if foreign_key_errors:
                raise DatabaseSchemaError(
                    "Database foreign key check failed"
                )

            return {
                "schema_version": DATABASE_VERSION,
                "integrity": "ok",
                "foreign_key_errors": 0,
                "tables": sorted(EXPECTED_TABLES),
            }

        finally:
            db.execute("ROLLBACK")
