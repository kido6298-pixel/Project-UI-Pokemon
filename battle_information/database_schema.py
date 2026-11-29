DATABASE_VERSION = 1
APPLICATION_ID = 0x42494E46

SCHEMA_STATEMENTS = (
    '''
    CREATE TABLE schema_metadata (
        key TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
    ) STRICT
    ''',

    '''
    CREATE TABLE battles (
        battle_id TEXT PRIMARY KEY NOT NULL,
        source TEXT NOT NULL
            CHECK (source IN ('DOLPHIN', 'SHOWDOWN')),
        created_at TEXT NOT NULL,
        record_json TEXT NOT NULL
            CHECK (json_valid(record_json)),
        content_hash TEXT NOT NULL
            CHECK (length(content_hash) = 64)
    ) STRICT
    ''',

    '''
    CREATE TABLE evidence (
        battle_id TEXT NOT NULL,
        evidence_id TEXT NOT NULL,
        captured_at TEXT NOT NULL,
        record_json TEXT NOT NULL
            CHECK (json_valid(record_json)),
        content_hash TEXT NOT NULL
            CHECK (length(content_hash) = 64),
        PRIMARY KEY (battle_id, evidence_id),
        FOREIGN KEY (battle_id)
            REFERENCES battles(battle_id)
    ) STRICT
    ''',

    '''
    CREATE TABLE observations (
        battle_id TEXT NOT NULL,
        observation_id TEXT NOT NULL,
        observed_at TEXT NOT NULL,
        record_json TEXT NOT NULL
            CHECK (json_valid(record_json)),
        content_hash TEXT NOT NULL
            CHECK (length(content_hash) = 64),
        PRIMARY KEY (battle_id, observation_id),
        FOREIGN KEY (battle_id)
            REFERENCES battles(battle_id)
    ) STRICT
    ''',

    '''
    CREATE TABLE observation_evidence (
        battle_id TEXT NOT NULL,
        observation_id TEXT NOT NULL,
        evidence_id TEXT NOT NULL,
        PRIMARY KEY (
            battle_id, observation_id, evidence_id
        ),
        FOREIGN KEY (battle_id, observation_id)
            REFERENCES observations(
                battle_id, observation_id
            ),
        FOREIGN KEY (battle_id, evidence_id)
            REFERENCES evidence(
                battle_id, evidence_id
            )
    ) STRICT
    ''',

    '''
    CREATE TABLE events (
        battle_id TEXT NOT NULL,
        event_id TEXT NOT NULL,
        sequence INTEGER NOT NULL
            CHECK (sequence >= 1),
        event_type TEXT NOT NULL,
        occurred_at TEXT NOT NULL,
        event_json TEXT NOT NULL
            CHECK (json_valid(event_json)),
        content_hash TEXT NOT NULL
            CHECK (length(content_hash) = 64),
        PRIMARY KEY (battle_id, event_id),
        UNIQUE (battle_id, sequence),
        FOREIGN KEY (battle_id)
            REFERENCES battles(battle_id)
    ) STRICT
    ''',

    '''
    CREATE TABLE event_evidence (
        battle_id TEXT NOT NULL,
        event_id TEXT NOT NULL,
        evidence_id TEXT NOT NULL,
        PRIMARY KEY (
            battle_id, event_id, evidence_id
        ),
        FOREIGN KEY (battle_id, event_id)
            REFERENCES events(battle_id, event_id),
        FOREIGN KEY (battle_id, evidence_id)
            REFERENCES evidence(
                battle_id, evidence_id
            )
    ) STRICT
    ''',

    '''
    CREATE TABLE state_checkpoints (
        battle_id TEXT NOT NULL,
        sequence INTEGER NOT NULL
            CHECK (sequence >= 1),
        state_json TEXT NOT NULL
            CHECK (json_valid(state_json)),
        state_hash TEXT NOT NULL
            CHECK (length(state_hash) = 64),
        event_chain_hash TEXT NOT NULL
            CHECK (length(event_chain_hash) = 64),
        PRIMARY KEY (battle_id, sequence),
        FOREIGN KEY (battle_id, sequence)
            REFERENCES events(battle_id, sequence)
    ) STRICT
    ''',

    '''
    CREATE INDEX idx_evidence_captured_at
    ON evidence(battle_id, captured_at)
    ''',

    '''
    CREATE INDEX idx_observations_observed_at
    ON observations(battle_id, observed_at)
    ''',

    '''
    CREATE INDEX idx_events_type
    ON events(battle_id, event_type, sequence)
    ''',
)

EXPECTED_TABLES = frozenset({
    "schema_metadata",
    "battles",
    "evidence",
    "observations",
    "observation_evidence",
    "events",
    "event_evidence",
    "state_checkpoints",
})
