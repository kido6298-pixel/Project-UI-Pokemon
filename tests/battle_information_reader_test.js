'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');

const {
    validateExport,
    readBattleInformation,
} = require('../src/battle_information_reader');

const python = process.platform === 'win32'
    ? 'py'
    : 'python3';

const root = path.resolve(__dirname, '..');

function fixture() {
    return {
        export_version: 1,
        database_version: 1,
        schema_version: 1,
        battle_id: 'b1',
        battle: { battle_id: 'b1' },
        state: {
            battle_id: 'b1',
            last_sequence: 1,
        },
        events: [{
            battle_id: 'b1',
            event_id: 'event-1',
            sequence: 1,
            provenance: {
                evidence_ids: ['e1'],
            },
        }],
        evidence: [{
            battle_id: 'b1',
            evidence_id: 'e1',
        }],
        observations: [],
        last_sequence: 1,
        checkpoint_count: 0,
        read_only: true,
        execution_authorized: false,
        ready_for_execution: false,
        ready_for_ai: false,
        export_scope: 'diagnostic',
    };
}

test('valid export', () => {
    assert.equal(
        validateExport(fixture(), 'b1').battle_id,
        'b1'
    );
});

test('unsupported version rejected', () => {
    const data = fixture();
    data.export_version = 999;

    assert.throws(
        () => validateExport(data, 'b1')
    );
});

test('wrong battle rejected', () => {
    assert.throws(
        () => validateExport(fixture(), 'b2')
    );
});

test('execution authorization rejected', () => {
    const data = fixture();
    data.execution_authorized = true;

    assert.throws(
        () => validateExport(data, 'b1')
    );
});

test('AI readiness rejected', () => {
    const data = fixture();
    data.ready_for_ai = true;

    assert.throws(
        () => validateExport(data, 'b1')
    );
});

test('event gap rejected', () => {
    const data = fixture();
    data.events[0].sequence = 2;

    assert.throws(
        () => validateExport(data, 'b1')
    );
});

test('missing evidence rejected', () => {
    const data = fixture();
    data.evidence = [];

    assert.throws(
        () => validateExport(data, 'b1')
    );
});

test('cross battle evidence rejected', () => {
    const data = fixture();
    data.evidence[0].battle_id = 'b2';

    assert.throws(
        () => validateExport(data, 'b1')
    );
});

test('duplicate evidence rejected', () => {
    const data = fixture();
    data.evidence.push({ ...data.evidence[0] });

    assert.throws(
        () => validateExport(data, 'b1')
    );
});

test('export recursively immutable', () => {
    const data = validateExport(fixture(), 'b1');

    assert.ok(Object.isFrozen(data));
    assert.ok(Object.isFrozen(data.events));
    assert.ok(Object.isFrozen(data.events[0]));
    assert.ok(
        Object.isFrozen(
            data.events[0].provenance.evidence_ids
        )
    );

    assert.throws(() => {
        data.events[0].sequence = 99;
    });
});

test('Python SQLite to Node integration', () => {
    const temp = fs.mkdtempSync(
        path.join(os.tmpdir(), 'bi-reader-')
    );

    const databasePath = path.join(
        temp, 'battle.db'
    );

    try {
        const script = `
import sys
from battle_information.records import BattleRecord
from battle_information.schema import Source
from battle_information.store import BattleInformationStore

store = BattleInformationStore.create(sys.argv[1])
store.save_battle(BattleRecord(
    battle_id="integration",
    source=Source.DOLPHIN,
    created_at="2026-11-29T00:00:00+00:00",
))
`;

        execFileSync(
            python,
            ['-B', '-c', script, databasePath],
            {
                cwd: root,
                timeout: 30000,
                windowsHide: true,
            }
        );

        const digest = () => crypto
            .createHash('sha256')
            .update(fs.readFileSync(databasePath))
            .digest('hex');

        const before = digest();

        const data = readBattleInformation({
            databasePath,
            battleId: 'integration',
        });

        assert.equal(data.battle_id, 'integration');
        assert.equal(data.last_sequence, 0);
        assert.equal(data.execution_authorized, false);
        assert.equal(data.ready_for_ai, false);
        assert.equal(digest(), before);

    } finally {
        fs.rmSync(temp, {
            recursive: true,
            force: true,
        });
    }
});
