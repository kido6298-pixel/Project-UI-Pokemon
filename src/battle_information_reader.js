'use strict';

const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');
const EXPORT_VERSION = 1;

function requireCondition(condition, message) {
    if (!condition) {
        throw new Error(message);
    }
}

function isObject(value) {
    return value !== null
        && typeof value === 'object'
        && !Array.isArray(value);
}

function deepFreeze(value) {
    if (value !== null && typeof value === 'object') {
        for (const item of Object.values(value)) {
            deepFreeze(item);
        }

        Object.freeze(value);
    }

    return value;
}

function validateExport(data, battleId) {
    requireCondition(
        isObject(data),
        'Invalid export object'
    );

    requireCondition(
        data.export_version === EXPORT_VERSION,
        'Unsupported export version'
    );

    requireCondition(
        data.database_version === 1
        && data.schema_version === 1,
        'Unsupported schema version'
    );

    requireCondition(
        data.battle_id === battleId,
        'Battle ID mismatch'
    );

    requireCondition(
        data.read_only === true
        && data.execution_authorized === false
        && data.ready_for_execution === false
        && data.ready_for_ai === false
        && data.export_scope === 'diagnostic',
        'Unsafe export flags'
    );

    requireCondition(
        isObject(data.battle)
        && data.battle.battle_id === battleId,
        'Invalid battle record'
    );

    requireCondition(
        isObject(data.state)
        && data.state.battle_id === battleId,
        'Invalid battle state'
    );

    requireCondition(
        Array.isArray(data.events)
        && Array.isArray(data.evidence)
        && Array.isArray(data.observations),
        'Invalid record collections'
    );

    requireCondition(
        Number.isSafeInteger(data.last_sequence)
        && data.last_sequence >= 0
        && data.last_sequence === data.events.length
        && data.state.last_sequence === data.last_sequence,
        'Invalid event sequence'
    );

    requireCondition(
        Number.isSafeInteger(data.checkpoint_count)
        && data.checkpoint_count >= 0
        && data.checkpoint_count <= data.last_sequence,
        'Invalid checkpoint count'
    );

    const evidenceIds = new Set();
    const observationIds = new Set();
    const eventIds = new Set();

    function validateIdentity(record, field, seen) {
        requireCondition(
            isObject(record)
            && record.battle_id === battleId
            && typeof record[field] === 'string'
            && record[field].trim().length > 0,
            'Invalid record identity'
        );

        requireCondition(
            !seen.has(record[field]),
            'Duplicate record identity'
        );

        seen.add(record[field]);
    }

    function validateProvenance(record) {
        requireCondition(
            isObject(record.provenance)
            && Array.isArray(
                record.provenance.evidence_ids
            ),
            'Invalid provenance'
        );

        const ids = record.provenance.evidence_ids;

        requireCondition(
            new Set(ids).size === ids.length,
            'Duplicate evidence reference'
        );

        for (const id of ids) {
            requireCondition(
                evidenceIds.has(id),
                'Missing evidence reference'
            );
        }
    }

    for (const record of data.evidence) {
        validateIdentity(
            record, 'evidence_id', evidenceIds
        );
    }

    for (const record of data.observations) {
        validateIdentity(
            record, 'observation_id', observationIds
        );

        validateProvenance(record);
    }

    for (const [index, event] of data.events.entries()) {
        validateIdentity(
            event, 'event_id', eventIds
        );

        requireCondition(
            event.sequence === index + 1,
            'Noncontiguous event sequence'
        );

        validateProvenance(event);
    }

    return deepFreeze(data);
}

function readBattleInformation({
    databasePath,
    battleId,
    pythonExecutable = process.platform === 'win32'
        ? 'py'
        : 'python3',
}) {
    requireCondition(
        typeof databasePath === 'string'
        && databasePath.trim().length > 0,
        'Database path required'
    );

    requireCondition(
        typeof battleId === 'string'
        && battleId.trim().length > 0,
        'Battle ID required'
    );

    const output = execFileSync(
        pythonExecutable,
        [
            '-B',
            '-m',
            'battle_information.exporter',
            '--database',
            path.resolve(databasePath),
            '--battle-id=' + battleId,
        ],
        {
            cwd: ROOT,
            encoding: 'utf8',
            timeout: 30000,
            maxBuffer: 32 * 1024 * 1024,
            windowsHide: true,
            shell: false,
        }
    );

    return validateExport(
        JSON.parse(output),
        battleId
    );
}

module.exports = {
    EXPORT_VERSION,
    validateExport,
    readBattleInformation,
};
