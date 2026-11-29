import hashlib
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path

from battle_information.database import (
    DatabaseSchemaError,
    check_database,
    connect_database,
    initialize_database,
)
from battle_information.database_schema import (
    APPLICATION_ID,
    DATABASE_VERSION,
    EXPECTED_TABLES,
)


class DatabaseTests(unittest.TestCase):

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.path = Path(self.temp.name) / "battle.db"

    def digest(self):
        return hashlib.sha256(
            self.path.read_bytes()
        ).hexdigest()

    def test_initialize(self):
        initialize_database(self.path)
        self.assertTrue(self.path.is_file())

    def test_schema_version(self):
        initialize_database(self.path)
        with closing(connect_database(self.path)) as db:
            self.assertEqual(
                db.execute(
                    "PRAGMA user_version"
                ).fetchone()[0],
                DATABASE_VERSION,
            )

    def test_application_id(self):
        initialize_database(self.path)
        with closing(connect_database(self.path)) as db:
            self.assertEqual(
                db.execute(
                    "PRAGMA application_id"
                ).fetchone()[0],
                APPLICATION_ID,
            )

    def test_all_tables(self):
        initialize_database(self.path)
        result = check_database(self.path)
        self.assertEqual(
            set(result["tables"]), EXPECTED_TABLES
        )

    def test_reinitialize(self):
        initialize_database(self.path)
        before = self.digest()
        initialize_database(self.path)
        self.assertEqual(before, self.digest())

    def test_integrity(self):
        initialize_database(self.path)
        result = check_database(self.path)
        self.assertEqual(result["integrity"], "ok")
        self.assertEqual(result["foreign_key_errors"], 0)

    def test_read_only(self):
        initialize_database(self.path)
        before = self.digest()

        with closing(connect_database(
            self.path, read_only=True
        )) as db:
            with self.assertRaises(sqlite3.OperationalError):
                db.execute(
                    "DELETE FROM schema_metadata"
                )

        self.assertEqual(before, self.digest())

    def test_missing_database_not_created(self):
        with self.assertRaises(sqlite3.OperationalError):
            connect_database(self.path)

        self.assertFalse(self.path.exists())

    def test_missing_read_only_not_created(self):
        with self.assertRaises(sqlite3.OperationalError):
            connect_database(self.path, read_only=True)

        self.assertFalse(self.path.exists())

    def test_unrelated_database_rejected(self):
        with closing(sqlite3.connect(self.path)) as db:
            db.execute(
                "CREATE TABLE actions(id TEXT PRIMARY KEY)"
            )
            db.commit()

        before = self.digest()

        with self.assertRaises(DatabaseSchemaError):
            initialize_database(self.path)

        self.assertEqual(before, self.digest())

    def test_future_version_rejected(self):
        initialize_database(self.path)

        with closing(connect_database(self.path)) as db:
            db.execute("PRAGMA user_version = 999")

        before = self.digest()

        with self.assertRaises(DatabaseSchemaError):
            initialize_database(self.path)

        self.assertEqual(before, self.digest())

    def test_metadata_conflict_rejected(self):
        initialize_database(self.path)

        with closing(connect_database(self.path)) as db:
            db.execute(
                "UPDATE schema_metadata SET value = '999' "
                "WHERE key = 'schema_version'"
            )

        before = self.digest()

        with self.assertRaises(DatabaseSchemaError):
            initialize_database(self.path)

        self.assertEqual(before, self.digest())

    def test_missing_table_rejected(self):
        initialize_database(self.path)

        with closing(connect_database(self.path)) as db:
            db.execute("DROP TABLE state_checkpoints")

        with self.assertRaises(DatabaseSchemaError):
            check_database(self.path)

    def test_unexpected_table_rejected(self):
        initialize_database(self.path)

        with closing(connect_database(self.path)) as db:
            db.execute("CREATE TABLE unexpected(id INTEGER)")

        with self.assertRaises(DatabaseSchemaError):
            check_database(self.path)

    def test_foreign_keys_enabled(self):
        initialize_database(self.path)

        with closing(connect_database(self.path)) as db:
            self.assertEqual(
                db.execute(
                    "PRAGMA foreign_keys"
                ).fetchone()[0],
                1,
            )

    def test_orphan_evidence_rejected(self):
        initialize_database(self.path)

        with closing(connect_database(self.path)) as db:
            with self.assertRaises(sqlite3.IntegrityError):
                db.execute(
                    "INSERT INTO evidence VALUES "
                    "(?, ?, ?, ?, ?)",
                    (
                        "missing-battle",
                        "e1",
                        "2026-11-29T00:00:00+00:00",
                        "{}",
                        "a" * 64,
                    ),
                )

    def test_read_only_check_preserves_hash(self):
        initialize_database(self.path)
        before = self.digest()
        check_database(self.path)
        self.assertEqual(before, self.digest())

    def test_schema_column_change_rejected(self):
        initialize_database(self.path)

        with closing(connect_database(self.path)) as db:
            db.execute(
                "ALTER TABLE battles "
                "ADD COLUMN unexpected TEXT"
            )

        with self.assertRaises(DatabaseSchemaError):
            check_database(self.path)


if __name__ == "__main__":
    unittest.main()
