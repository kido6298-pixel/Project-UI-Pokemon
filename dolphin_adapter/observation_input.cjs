"use strict";

/**
 * Strict diagnostic observation input validation.
 *
 * No inference, posterior update, database access,
 * or controller execution is authorized.
 */

const SCHEMA_VERSION = 1;
const MAX_INPUT_BYTES = 65536;

const SAFETY_FLAGS = Object.freeze([
    "capture_provenance_verified",
    "continuity_verified",
    "identity_verified",
    "recognition_calibrated",
    "hp_calibrated",
    "event_coverage_confirmed",
    "formal_evidence_authorized",
    "probability_update_authorized",
    "formal_candidate_elimination_authorized",
    "usable_for_inference",
    "execution_authorized",
    "ready_for_execution",
]);

const HP_SCREENS = new Set([
    "battle_command",
    "battle_move",
]);

function requireCondition(condition, message) {
    if (!condition) {
        throw new TypeError(message);
    }
}

function isObject(value) {
    return value !== null
        && typeof value === "object"
        && !Array.isArray(value)
        && (
            Object.getPrototypeOf(value) === Object.prototype
            || Object.getPrototypeOf(value) === null
        );
}

function requireKeys(value, expected, name) {
    requireCondition(isObject(value), `${name}: invalid object`);

    const keys = Reflect.ownKeys(value);

    requireCondition(
        keys.length === expected.length
        && expected.every(
            key => Object.hasOwn(value, key)
        ),
        `${name}: invalid fields`
    );

    for (const key of keys) {
        const descriptor =
            Object.getOwnPropertyDescriptor(value, key);

        requireCondition(
            descriptor
            && Object.hasOwn(descriptor, "value")
            && descriptor.enumerable === true,
            `${name}: invalid property`
        );
    }
}

function validText(value) {
    return typeof value === "string"
        && value.trim().length > 0
        && Array.from(value).length <= 256;
}

function validInteger(value) {
    return Number.isSafeInteger(value)
        && value >= 0;
}

function validRange(value) {
    return Array.isArray(value)
        && value.length === 2
        && Object.hasOwn(value, 0)
        && Object.hasOwn(value, 1)
        && value.every(number =>
            typeof number === "number"
            && Number.isFinite(number)
            && number >= 0
            && number <= 100
        )
        && value[0] <= value[1];
}

function equalRange(a, b) {
    return validRange(a)
        && validRange(b)
        && a[0] === b[0]
        && a[1] === b[1];
}

function validateObservationEnvelope(value) {
    requireKeys(value, [
        "schema_version",
        "mode",
        "capture",
        "screen",
        "own",
        "enemy",
        "message",
        "diagnostics",
        "diagnostic_only",
        "formal_evidence",
        ...SAFETY_FLAGS,
    ], "envelope");

    requireCondition(
        value.schema_version === SCHEMA_VERSION,
        "Unsupported schema version"
    );

    requireCondition(
        value.mode === "diagnostic_observation",
        "Invalid observation mode"
    );

    requireCondition(
        value.diagnostic_only === true,
        "Diagnostic mode required"
    );

    requireCondition(
        value.formal_evidence === null,
        "Formal evidence prohibited"
    );

    for (const flag of SAFETY_FLAGS) {
        requireCondition(
            value[flag] === false,
            `Unsafe flag: ${flag}`
        );
    }

    const capture = value.capture;

    requireKeys(capture, [
        "battle_id",
        "stream_id",
        "sequence",
        "image_sha256",
        "continuity_confirmed",
    ], "capture");

    requireCondition(
        validText(capture.battle_id),
        "Invalid battle ID"
    );

    requireCondition(
        validText(capture.stream_id),
        "Invalid stream ID"
    );

    requireCondition(
        validInteger(capture.sequence),
        "Invalid sequence"
    );

    requireCondition(
        typeof capture.image_sha256 === "string"
        && capture.image_sha256.length === 64
        && /^[0-9a-f]{64}$/.test(capture.image_sha256),
        "Invalid image hash"
    );

    requireCondition(
        typeof capture.continuity_confirmed === "boolean",
        "Invalid continuity flag"
    );

    requireCondition(
        validText(value.screen),
        "Invalid screen"
    );

    const own = value.own;

    requireKeys(own, [
        "species",
        "current_hp",
        "max_hp",
    ], "own");

    requireCondition(
        own.species === null || validText(own.species),
        "Invalid own species"
    );

    requireCondition(
        (own.current_hp === null) === (own.max_hp === null),
        "Incomplete own HP"
    );

    if (own.current_hp !== null) {
        requireCondition(
            validInteger(own.current_hp)
            && validInteger(own.max_hp)
            && own.max_hp >= 1
            && own.max_hp <= 714
            && own.current_hp <= own.max_hp
            && own.species !== null,
            "Invalid own HP"
        );
    }

    const enemy = value.enemy;

    requireKeys(enemy, [
        "species",
        "subject_id",
        "appearance_id",
        "current_hp_range",
        "last_available_reference",
        "reference_is_stale",
    ], "enemy");

    for (const field of ["species", "subject_id"]) {
        requireCondition(
            enemy[field] === null
            || validText(enemy[field]),
            `Invalid enemy ${field}`
        );
    }

    requireCondition(
        enemy.appearance_id === null
        || validInteger(enemy.appearance_id),
        "Invalid appearance ID"
    );

    const identityComplete = [
        enemy.species,
        enemy.subject_id,
        enemy.appearance_id,
    ].every(item => item !== null);

    const hp = enemy.current_hp_range;
    const reference = enemy.last_available_reference;
    const stale = enemy.reference_is_stale;

    requireCondition(
        typeof stale === "boolean",
        "Invalid stale flag"
    );

    if (hp !== null) {
        requireCondition(
            identityComplete
            && validRange(hp)
            && stale === false,
            "Invalid current enemy HP"
        );
    }

    if (reference !== null) {
        requireCondition(
            identityComplete,
            "Missing reference identity"
        );

        requireKeys(reference, [
            "battle_id",
            "stream_id",
            "subject_id",
            "species",
            "appearance_id",
            "sequence",
            "diagnostic_percent_range",
        ], "reference");

        for (const field of ["battle_id", "stream_id"]) {
            requireCondition(
                reference[field] === capture[field],
                "Reference capture identity mismatch"
            );
        }

        for (const field of [
            "species",
            "subject_id",
            "appearance_id",
        ]) {
            requireCondition(
                reference[field] === enemy[field],
                "Reference enemy identity mismatch"
            );
        }

        requireCondition(
            validInteger(reference.appearance_id)
            && validInteger(reference.sequence)
            && reference.sequence <= capture.sequence
            && validRange(reference.diagnostic_percent_range),
            "Invalid reference"
        );

        if (stale) {
            requireCondition(
                hp === null
                && reference.sequence < capture.sequence
                && capture.continuity_confirmed === true,
                "Invalid stale reference"
            );
        } else {
            requireCondition(
                hp !== null
                && reference.sequence === capture.sequence
                && equalRange(
                    hp,
                    reference.diagnostic_percent_range
                ),
                "Invalid current reference"
            );
        }
    } else {
        requireCondition(
            stale === false,
            "Stale flag without reference"
        );
    }

    const message = value.message;

    requireKeys(message, [
        "actor_candidate",
        "move_candidate",
        "message_candidate",
    ], "message");

    const actor = message.actor_candidate;
    const move = message.move_candidate;

    requireCondition(
        actor === null
        || actor === "own"
        || actor === "enemy",
        "Invalid actor"
    );

    requireCondition(
        move === null || validText(move),
        "Invalid move"
    );

    requireCondition(
        actor === null || move !== null,
        "Actor without move"
    );

    requireCondition(
        typeof message.message_candidate === "boolean"
        && message.message_candidate === (
            actor !== null && move !== null
        ),
        "Invalid message flag"
    );

    const hpAllowed = HP_SCREENS.has(value.screen)
        && actor === null
        && move === null;

    if (!hpAllowed) {
        requireCondition(
            own.current_hp === null
            && hp === null,
            "HP unavailable on this screen"
        );
    }

    requireKeys(value.diagnostics, [
        "hp_change",
        "temporal_association",
    ], "diagnostics");

    requireCondition(
        value.diagnostics.hp_change === null
        && value.diagnostics.temporal_association === null,
        "Unsupported diagnostic payload"
    );

    return true;
}

function parseObservationEnvelope(text) {
    requireCondition(
        typeof text === "string",
        "JSON text required"
    );

    requireCondition(
        Buffer.byteLength(text, "utf8") <= MAX_INPUT_BYTES,
        "Observation input too large"
    );

    const value = JSON.parse(text);

    validateObservationEnvelope(value);

    return value;
}

function copyObservationEnvelope(value) {
    validateObservationEnvelope(value);

    return parseObservationEnvelope(
        JSON.stringify(value)
    );
}

module.exports = Object.freeze({
    SCHEMA_VERSION,
    MAX_INPUT_BYTES,
    SAFETY_FLAGS,
    validateObservationEnvelope,
    parseObservationEnvelope,
    copyObservationEnvelope,
});
