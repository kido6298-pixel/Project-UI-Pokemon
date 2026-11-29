import json
from contextlib import contextmanager, closing
from pathlib import Path

from .database import (
    connect_database,
    initialize_database,
    validate_schema,
)
from .records import (
    BattleRecord,
    EvidenceRecord,
    ObservationRecord,
)
from .schema import (
    Source,
    Certainty,
    Provenance,
    BattleStatus,
    Outcome,
    BattleEvent,
    EventType,
)
from .serialization import (
    canonical_json,
    content_hash,
)


from .events import validate_event
from .reducer import BattleState, create_state, reduce_event


class RecordConflictError(ValueError):
    pass


class RecordIntegrityError(RuntimeError):
    pass


class MissingRecordError(ValueError):
    pass


def decode_provenance(data):
    if data is None:
        return None

    return Provenance(
        source=Source(data["source"]),
        certainty=Certainty(data["certainty"]),
        evidence_ids=tuple(data["evidence_ids"]),
    )


def decode_battle(data):
    data = dict(data)
    data["source"] = Source(data["source"])
    data["status"] = BattleStatus(data["status"])
    data["outcome"] = Outcome(data["outcome"])
    data["outcome_provenance"] = decode_provenance(
        data["outcome_provenance"]
    )
    return BattleRecord(**data)


def decode_evidence(data):
    data = dict(data)
    data["source"] = Source(data["source"])
    return EvidenceRecord(**data)


def decode_observation(data):
    data = dict(data)
    data["provenance"] = decode_provenance(
        data["provenance"]
    )
    return ObservationRecord(**data)


def decode_event(data):
    data = dict(data)
    data["event_type"] = EventType(data["event_type"])
    data["provenance"] = decode_provenance(
        data["provenance"]
    )
    event = BattleEvent(**data)
    validate_event(event)
    return event


def decode_checked(text, digest, decoder):
    try:
        data = json.loads(text)
        record = decoder(data)

        if canonical_json(record) != text:
            raise RecordIntegrityError(
                "Noncanonical record content"
            )

        if content_hash(record) != digest:
            raise RecordIntegrityError(
                "Record hash mismatch"
            )

        return record

    except RecordIntegrityError:
        raise

    except (ValueError, TypeError, KeyError) as error:
        raise RecordIntegrityError(
            "Invalid stored record"
        ) from error


class BattleInformationStore:

    def __init__(self, path):
        self.path = Path(path).resolve()

        with closing(connect_database(
            self.path, read_only=True
        )) as db:
            validate_schema(db)

    @classmethod
    def create(cls, path):
        initialize_database(path)
        return cls(path)

    @contextmanager
    def _transaction(self, *, write=False):
        with closing(connect_database(
            self.path, read_only=not write
        )) as db:

            db.execute(
                "BEGIN IMMEDIATE" if write else "BEGIN"
            )

            try:
                validate_schema(db)
                yield db
                db.execute("COMMIT")

            except BaseException:
                if db.in_transaction:
                    db.execute("ROLLBACK")
                raise

    def _read_battle(self, db, battle_id):
        row = db.execute(
            "SELECT * FROM battles WHERE battle_id = ?",
            (battle_id,),
        ).fetchone()

        if row is None:
            return None

        record = decode_checked(
            row["record_json"],
            row["content_hash"],
            decode_battle,
        )

        if (
            record.battle_id != row["battle_id"]
            or record.source.value != row["source"]
            or record.created_at != row["created_at"]
        ):
            raise RecordIntegrityError(
                "Battle index mismatch"
            )

        return record

    def _read_evidence(
        self, db, battle_id, evidence_id
    ):
        row = db.execute(
            "SELECT * FROM evidence "
            "WHERE battle_id = ? AND evidence_id = ?",
            (battle_id, evidence_id),
        ).fetchone()

        if row is None:
            return None

        record = decode_checked(
            row["record_json"],
            row["content_hash"],
            decode_evidence,
        )

        if (
            record.battle_id != row["battle_id"]
            or record.evidence_id != row["evidence_id"]
            or (record.captured_at or "") != row["captured_at"]
        ):
            raise RecordIntegrityError(
                "Evidence index mismatch"
            )

        return record

    def _read_observation(
        self, db, battle_id, observation_id
    ):
        row = db.execute(
            "SELECT * FROM observations "
            "WHERE battle_id = ? AND observation_id = ?",
            (battle_id, observation_id),
        ).fetchone()

        if row is None:
            return None

        record = decode_checked(
            row["record_json"],
            row["content_hash"],
            decode_observation,
        )

        if (
            record.battle_id != row["battle_id"]
            or record.observation_id != row["observation_id"]
            or (record.observed_at or "") != row["observed_at"]
        ):
            raise RecordIntegrityError(
                "Observation index mismatch"
            )

        links = {
            item[0]
            for item in db.execute(
                "SELECT evidence_id "
                "FROM observation_evidence "
                "WHERE battle_id = ? "
                "AND observation_id = ?",
                (battle_id, observation_id),
            )
        }

        if links != set(record.provenance.evidence_ids):
            raise RecordIntegrityError(
                "Observation evidence links mismatch"
            )

        for evidence_id in links:
            if self._read_evidence(
                db, battle_id, evidence_id
            ) is None:
                raise RecordIntegrityError(
                    "Missing observation evidence"
                )

        return record

    def _require_battle(self, db, battle_id):
        record = self._read_battle(db, battle_id)

        if record is None:
            raise MissingRecordError(
                "Unknown battle: " + battle_id
            )

        return record

    def _require_evidence(
        self, db, battle_id, evidence_ids
    ):
        for evidence_id in evidence_ids:
            if self._read_evidence(
                db, battle_id, evidence_id
            ) is None:
                raise MissingRecordError(
                    "Unknown evidence: " + evidence_id
                )

    @staticmethod
    def _duplicate(existing, incoming):
        if canonical_json(existing) != canonical_json(
            incoming
        ):
            raise RecordConflictError(
                "Record identity already has different content"
            )

        return False

    def _save_battle(self, db, record):
        if not isinstance(record, BattleRecord):
            raise TypeError("Expected BattleRecord")

        existing = self._read_battle(
            db, record.battle_id
        )

        if existing is not None:
            return self._duplicate(existing, record)

        if record.status != BattleStatus.CREATED:
            raise ValueError(
                "New battle must have CREATED status"
            )

        db.execute(
            "INSERT INTO battles "
            "(battle_id, source, created_at, "
            "record_json, content_hash) "
            "VALUES (?, ?, ?, ?, ?)",
            (
                record.battle_id,
                record.source.value,
                record.created_at,
                canonical_json(record),
                content_hash(record),
            ),
        )

        return True

    def _save_evidence(self, db, record):
        if not isinstance(record, EvidenceRecord):
            raise TypeError("Expected EvidenceRecord")

        self._require_battle(db, record.battle_id)

        existing = self._read_evidence(
            db, record.battle_id, record.evidence_id
        )

        if existing is not None:
            return self._duplicate(existing, record)

        db.execute(
            "INSERT INTO evidence "
            "(battle_id, evidence_id, captured_at, "
            "record_json, content_hash) "
            "VALUES (?, ?, ?, ?, ?)",
            (
                record.battle_id,
                record.evidence_id,
                record.captured_at or "",
                canonical_json(record),
                content_hash(record),
            ),
        )

        return True

    def _save_observation(self, db, record):
        if not isinstance(record, ObservationRecord):
            raise TypeError("Expected ObservationRecord")

        self._require_battle(db, record.battle_id)

        existing = self._read_observation(
            db, record.battle_id, record.observation_id
        )

        if existing is not None:
            return self._duplicate(existing, record)

        self._require_evidence(
            db,
            record.battle_id,
            record.provenance.evidence_ids,
        )

        db.execute(
            "INSERT INTO observations "
            "(battle_id, observation_id, observed_at, "
            "record_json, content_hash) "
            "VALUES (?, ?, ?, ?, ?)",
            (
                record.battle_id,
                record.observation_id,
                record.observed_at or "",
                canonical_json(record),
                content_hash(record),
            ),
        )

        db.executemany(
            "INSERT INTO observation_evidence "
            "(battle_id, observation_id, evidence_id) "
            "VALUES (?, ?, ?)",
            (
                (
                    record.battle_id,
                    record.observation_id,
                    evidence_id,
                )
                for evidence_id
                in record.provenance.evidence_ids
            ),
        )

        return True

    def save_battle(self, record):
        with self._transaction(write=True) as db:
            return self._save_battle(db, record)

    def save_evidence(self, record):
        with self._transaction(write=True) as db:
            return self._save_evidence(db, record)

    def save_observation(self, record):
        with self._transaction(write=True) as db:
            return self._save_observation(db, record)

    def save_bundle(
        self,
        *,
        battles=(),
        evidence=(),
        observations=(),
        events=(),
    ):
        with self._transaction(write=True) as db:
            result = {
                "battles": sum(
                    self._save_battle(db, record)
                    for record in battles
                ),
                "evidence": sum(
                    self._save_evidence(db, record)
                    for record in evidence
                ),
                "observations": sum(
                    self._save_observation(db, record)
                    for record in observations
                ),
            }

            states = {}
            event_count = sum(
                self._save_event(db, event, states)
                for event in events
            )

            if event_count or states:
                result["events"] = event_count

            return result

    def get_battle(self, battle_id):
        with self._transaction() as db:
            return self._read_battle(db, battle_id)

    def get_evidence(self, battle_id, evidence_id):
        with self._transaction() as db:
            return self._read_evidence(
                db, battle_id, evidence_id
            )

    def get_observation(
        self, battle_id, observation_id
    ):
        with self._transaction() as db:
            return self._read_observation(
                db, battle_id, observation_id
            )

    def _decode_event_row(self, db, row):
        event = decode_checked(
            row["event_json"],
            row["content_hash"],
            decode_event,
        )

        if (
            event.battle_id != row["battle_id"]
            or event.event_id != row["event_id"]
            or event.sequence != row["sequence"]
            or event.event_type.value != row["event_type"]
            or (event.occurred_at or "") != row["occurred_at"]
        ):
            raise RecordIntegrityError(
                "Event index mismatch"
            )

        links = {
            item[0]
            for item in db.execute(
                "SELECT evidence_id FROM event_evidence "
                "WHERE battle_id = ? AND event_id = ?",
                (event.battle_id, event.event_id),
            )
        }

        if links != set(event.provenance.evidence_ids):
            raise RecordIntegrityError(
                "Event evidence links mismatch"
            )

        for evidence_id in links:
            if self._read_evidence(
                db, event.battle_id, evidence_id
            ) is None:
                raise RecordIntegrityError(
                    "Missing event evidence"
                )

        return event

    def _read_event(self, db, battle_id, event_id):
        row = db.execute(
            "SELECT * FROM events "
            "WHERE battle_id = ? AND event_id = ?",
            (battle_id, event_id),
        ).fetchone()

        if row is None:
            return None

        return self._decode_event_row(db, row)

    def _read_events(self, db, battle_id):
        self._require_battle(db, battle_id)

        rows = db.execute(
            "SELECT * FROM events "
            "WHERE battle_id = ? ORDER BY sequence",
            (battle_id,),
        ).fetchall()

        return tuple(
            self._decode_event_row(db, row)
            for row in rows
        )

    def _replay_state(self, db, battle_id):
        state = create_state(battle_id)

        for event in self._read_events(db, battle_id):
            try:
                state = reduce_event(state, event)

            except (ValueError, TypeError, KeyError) as error:
                raise RecordIntegrityError(
                    "Stored event history is invalid"
                ) from error

        return state

    def _save_event(self, db, event, states=None):
        if not isinstance(event, BattleEvent):
            raise TypeError("Expected BattleEvent")

        validate_event(event)

        self._require_battle(db, event.battle_id)

        if states is None:
            states = {}

        if event.battle_id not in states:
            states[event.battle_id] = self._replay_state(
                db, event.battle_id
            )

        state = states[event.battle_id]

        existing = self._read_event(
            db, event.battle_id, event.event_id
        )

        if existing is not None:
            return self._duplicate(existing, event)

        sequence_owner = db.execute(
            "SELECT event_id FROM events "
            "WHERE battle_id = ? AND sequence = ?",
            (event.battle_id, event.sequence),
        ).fetchone()

        if sequence_owner is not None:
            raise RecordConflictError(
                "Event sequence already occupied"
            )

        self._require_evidence(
            db,
            event.battle_id,
            event.provenance.evidence_ids,
        )

        next_state = reduce_event(state, event)

        db.execute(
            "INSERT INTO events "
            "(battle_id, event_id, sequence, "
            "event_type, occurred_at, "
            "event_json, content_hash) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (
                event.battle_id,
                event.event_id,
                event.sequence,
                event.event_type.value,
                event.occurred_at or "",
                canonical_json(event),
                content_hash(event),
            ),
        )

        db.executemany(
            "INSERT INTO event_evidence "
            "(battle_id, event_id, evidence_id) "
            "VALUES (?, ?, ?)",
            (
                (
                    event.battle_id,
                    event.event_id,
                    evidence_id,
                )
                for evidence_id
                in event.provenance.evidence_ids
            ),
        )

        states[event.battle_id] = next_state

        return True

    def save_event(self, event):
        with self._transaction(write=True) as db:
            return self._save_event(db, event)

    def save_events(self, events):
        with self._transaction(write=True) as db:
            states = {}

            return sum(
                self._save_event(db, event, states)
                for event in events
            )

    def get_event(self, battle_id, event_id):
        with self._transaction() as db:
            return self._read_event(
                db, battle_id, event_id
            )

    def get_events(self, battle_id):
        with self._transaction() as db:
            return self._read_events(db, battle_id)

    def get_state(self, battle_id):
        with self._transaction() as db:
            return self._replay_state(db, battle_id)

    def _checkpoint_material(
        self, db, battle_id, sequence=None
    ):
        self._require_battle(db, battle_id)

        if sequence is not None and (
            type(sequence) is not int or sequence < 1
        ):
            raise ValueError("Invalid checkpoint sequence")

        events = self._read_events(db, battle_id)
        state = create_state(battle_id)
        chain = []

        for event in events:
            if (
                sequence is not None
                and event.sequence > sequence
            ):
                break

            try:
                state = reduce_event(state, event)

            except (ValueError, TypeError, KeyError) as error:
                raise RecordIntegrityError(
                    "Invalid checkpoint event history"
                ) from error

            chain.append(content_hash(event))

        if state.last_sequence == 0:
            raise ValueError(
                "Checkpoint requires at least one event"
            )

        if (
            sequence is not None
            and state.last_sequence != sequence
        ):
            raise ValueError(
                "Checkpoint sequence does not exist"
            )

        return state, content_hash(chain)

    def _validate_checkpoint_row(self, db, row):
        state, chain_hash = self._checkpoint_material(
            db,
            row["battle_id"],
            row["sequence"],
        )

        if canonical_json(state) != row["state_json"]:
            raise RecordIntegrityError(
                "Checkpoint state content mismatch"
            )

        if content_hash(state) != row["state_hash"]:
            raise RecordIntegrityError(
                "Checkpoint state hash mismatch"
            )

        if chain_hash != row["event_chain_hash"]:
            raise RecordIntegrityError(
                "Checkpoint event chain mismatch"
            )

        return state

    def save_checkpoint(
        self, battle_id, sequence=None
    ):
        with self._transaction(write=True) as db:
            state, chain_hash = self._checkpoint_material(
                db, battle_id, sequence
            )

            sequence = state.last_sequence

            existing = db.execute(
                "SELECT * FROM state_checkpoints "
                "WHERE battle_id = ? AND sequence = ?",
                (battle_id, sequence),
            ).fetchone()

            if existing is not None:
                self._validate_checkpoint_row(
                    db, existing
                )
                return False

            db.execute(
                "INSERT INTO state_checkpoints "
                "(battle_id, sequence, state_json, "
                "state_hash, event_chain_hash) "
                "VALUES (?, ?, ?, ?, ?)",
                (
                    battle_id,
                    sequence,
                    canonical_json(state),
                    content_hash(state),
                    chain_hash,
                ),
            )

            return True

    def get_checkpoint(
        self, battle_id, sequence=None
    ):
        if sequence is not None and (
            type(sequence) is not int or sequence < 1
        ):
            raise ValueError("Invalid checkpoint sequence")

        with self._transaction() as db:
            self._require_battle(db, battle_id)

            if sequence is None:
                row = db.execute(
                    "SELECT * FROM state_checkpoints "
                    "WHERE battle_id = ? "
                    "ORDER BY sequence DESC LIMIT 1",
                    (battle_id,),
                ).fetchone()

            else:
                row = db.execute(
                    "SELECT * FROM state_checkpoints "
                    "WHERE battle_id = ? AND sequence = ?",
                    (battle_id, sequence),
                ).fetchone()

            if row is None:
                return None

            return self._validate_checkpoint_row(
                db, row
            )

    def restore_state(self, battle_id):
        with self._transaction() as db:
            self._require_battle(db, battle_id)

            row = db.execute(
                "SELECT * FROM state_checkpoints "
                "WHERE battle_id = ? "
                "ORDER BY sequence DESC LIMIT 1",
                (battle_id,),
            ).fetchone()

            if row is None:
                return self._replay_state(
                    db, battle_id
                )

            state = self._validate_checkpoint_row(
                db, row
            )

            for event in self._read_events(
                db, battle_id
            ):
                if event.sequence <= state.last_sequence:
                    continue

                try:
                    state = reduce_event(state, event)

                except (
                    ValueError, TypeError, KeyError
                ) as error:
                    raise RecordIntegrityError(
                        "Invalid event after checkpoint"
                    ) from error

            return state

    def verify_checkpoints(self, battle_id):
        with self._transaction() as db:
            self._require_battle(db, battle_id)

            rows = db.execute(
                "SELECT * FROM state_checkpoints "
                "WHERE battle_id = ? ORDER BY sequence",
                (battle_id,),
            ).fetchall()

            for row in rows:
                self._validate_checkpoint_row(
                    db, row
                )

            return len(rows)
