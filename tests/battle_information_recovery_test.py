import hashlib
import json
import subprocess
import sys
import tempfile
import time
import unittest
from contextlib import closing
from pathlib import Path

from battle_information.database import (
    check_database,
    connect_database,
)
from battle_information.records import (
    BattleRecord,
    EvidenceRecord,
)
from battle_information.schema import (
    BattleEvent,
    BattleStatus,
    Certainty,
    EventType,
    Provenance,
    Source,
)
from battle_information.store import (
    BattleInformationStore,
)


TIME = "2026-11-29T00:00:00+00:00"

CHILD_SOURCE = r'''
import json
import os
import sys
import time
from pathlib import Path

from battle_information.database import connect_database
from battle_information.schema import (
    BattleEvent,
    Certainty,
    EventType,
    Provenance,
    Source,
)
from battle_information.store import (
    BattleInformationStore,
    RecordConflictError,
)

path = Path(sys.argv[1])
mode = sys.argv[2]
signal = Path(sys.argv[3])

store = BattleInformationStore(path)

event = BattleEvent(
    event_id="event-1",
    battle_id="b1",
    sequence=1,
    event_type=EventType.BATTLE_STARTED,
    occurred_at="2026-11-29T00:00:00+00:00",
    provenance=Provenance(
        source=Source.MANUAL,
        certainty=Certainty.CONFIRMED,
        evidence_ids=("e1",),
    ),
)

if mode == "uncommitted":
    db = connect_database(path)
    db.execute("BEGIN IMMEDIATE")
    store._save_event(db, event)
    signal.write_text("READY", encoding="utf-8")

    while True:
        time.sleep(0.05)

elif mode == "committed":
    store.save_event(event)
    signal.write_text("READY", encoding="utf-8")

    while True:
        time.sleep(0.05)

elif mode in ("duplicate", "conflict"):
    from dataclasses import replace

    if mode == "conflict":
        event = replace(
            event,
            occurred_at="2026-11-29T00:01:00+00:00",
        )

    deadline = time.monotonic() + 15

    while not signal.exists():
        if time.monotonic() > deadline:
            raise RuntimeError("Start signal timeout")

        time.sleep(0.01)

    try:
        result = store.save_event(event)

        print(json.dumps({
            "result": "INSERTED" if result else "DUPLICATE"
        }), flush=True)

    except RecordConflictError:
        print(json.dumps({
            "result": "CONFLICT"
        }), flush=True)

else:
    raise RuntimeError("Unknown child mode")
'''


class RecoveryTests(unittest.TestCase):

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)

        self.root = Path(self.temp.name)
        self.path = self.root / "battle.db"
        self.signal = self.root / "signal"

        self.store = BattleInformationStore.create(
            self.path
        )

        self.store.save_bundle(
            battles=[
                BattleRecord(
                    battle_id="b1",
                    source=Source.DOLPHIN,
                    created_at=TIME,
                )
            ],
            evidence=[
                EvidenceRecord(
                    evidence_id="e1",
                    battle_id="b1",
                    source=Source.MANUAL,
                    captured_at=TIME,
                    kind="manual",
                    description="Synthetic recovery evidence",
                )
            ],
        )

        self.event = BattleEvent(
            event_id="event-1",
            battle_id="b1",
            sequence=1,
            event_type=EventType.BATTLE_STARTED,
            occurred_at=TIME,
            provenance=Provenance(
                source=Source.MANUAL,
                certainty=Certainty.CONFIRMED,
                evidence_ids=("e1",),
            ),
        )

    def stop_child(self, child):
        if child.poll() is None:
            child.kill()

        child.communicate(timeout=15)

    def spawn(self, mode):
        child = subprocess.Popen(
            [
                sys.executable,
                "-B",
                "-c",
                CHILD_SOURCE,
                str(self.path),
                mode,
                str(self.signal),
            ],
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )

        self.addCleanup(self.stop_child, child)

        return child

    def wait_ready(self, child):
        deadline = time.monotonic() + 15

        while not self.signal.exists():
            if child.poll() is not None:
                out, err = child.communicate()

                self.fail(
                    "Child exited before ready: "
                    + out + err
                )

            if time.monotonic() > deadline:
                self.fail("Child ready timeout")

            time.sleep(0.02)

    def result(self, child):
        out, err = child.communicate(timeout=20)

        self.assertEqual(
            child.returncode, 0, err
        )

        return json.loads(out)["result"]

    def assert_integrity(self):
        result = check_database(self.path)

        self.assertEqual(result["integrity"], "ok")
        self.assertEqual(result["foreign_key_errors"], 0)

    def test_uncommitted_process_termination(self):
        child = self.spawn("uncommitted")
        self.wait_ready(child)
        self.stop_child(child)

        self.assertEqual(
            self.store.get_events("b1"), ()
        )

        self.assert_integrity()

    def test_committed_process_termination(self):
        child = self.spawn("committed")
        self.wait_ready(child)
        self.stop_child(child)

        self.assertEqual(
            self.store.get_events("b1"),
            (self.event,),
        )

        self.assertEqual(
            self.store.get_state("b1").status,
            BattleStatus.ACTIVE,
        )

        self.assert_integrity()

    def test_recovery_allows_retry(self):
        child = self.spawn("uncommitted")
        self.wait_ready(child)
        self.stop_child(child)

        self.assertTrue(
            self.store.save_event(self.event)
        )

        self.assertEqual(
            self.store.get_events("b1"),
            (self.event,),
        )

        self.assert_integrity()

    def test_uncommitted_data_invisible(self):
        child = self.spawn("uncommitted")
        self.wait_ready(child)

        self.assertEqual(
            self.store.get_events("b1"), ()
        )

        self.assertEqual(
            self.store.get_state("b1").status,
            BattleStatus.CREATED,
        )

        self.stop_child(child)
        self.assert_integrity()

    def test_concurrent_identical_events(self):
        first = self.spawn("duplicate")
        second = self.spawn("duplicate")

        self.signal.write_text(
            "GO", encoding="utf-8"
        )

        results = sorted([
            self.result(first),
            self.result(second),
        ])

        self.assertEqual(
            results,
            ["DUPLICATE", "INSERTED"],
        )

        self.assertEqual(
            self.store.get_events("b1"),
            (self.event,),
        )

        self.assert_integrity()

    def test_concurrent_conflicting_events(self):
        first = self.spawn("duplicate")
        second = self.spawn("conflict")

        self.signal.write_text(
            "GO", encoding="utf-8"
        )

        results = sorted([
            self.result(first),
            self.result(second),
        ])

        self.assertEqual(
            results,
            ["CONFLICT", "INSERTED"],
        )

        events = self.store.get_events("b1")

        self.assertEqual(len(events), 1)
        self.assertEqual(events[0].sequence, 1)

        self.assert_integrity()

    def test_no_orphan_links_after_crash(self):
        child = self.spawn("uncommitted")
        self.wait_ready(child)
        self.stop_child(child)

        with closing(connect_database(
            self.path, read_only=True
        )) as db:

            self.assertEqual(
                db.execute(
                    "SELECT COUNT(*) FROM events"
                ).fetchone()[0],
                0,
            )

            self.assertEqual(
                db.execute(
                    "SELECT COUNT(*) FROM event_evidence"
                ).fetchone()[0],
                0,
            )

        self.assert_integrity()

    def test_committed_retry_is_idempotent(self):
        child = self.spawn("committed")
        self.wait_ready(child)
        self.stop_child(child)

        before = hashlib.sha256(
            self.path.read_bytes()
        ).hexdigest()

        self.assertFalse(
            self.store.save_event(self.event)
        )

        after = hashlib.sha256(
            self.path.read_bytes()
        ).hexdigest()

        self.assertEqual(before, after)
        self.assert_integrity()


if __name__ == "__main__":
    unittest.main()
