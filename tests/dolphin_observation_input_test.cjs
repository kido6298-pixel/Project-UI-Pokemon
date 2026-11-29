"use strict";

const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");

const {
    SAFETY_FLAGS,
    MAX_INPUT_BYTES,
    validateObservationEnvelope,
    parseObservationEnvelope,
    copyObservationEnvelope,
} = require("../dolphin_adapter/observation_input.cjs");

let assertions = 0;
const start = performance.now();

function check(condition) {
    assert.ok(condition);
    assertions++;
}

function reject(fn) {
    assert.throws(fn);
    assertions++;
}

function make() {
    return {
        schema_version: 1,
        mode: "diagnostic_observation",
        capture: {
            battle_id: "battle-1",
            stream_id: "stream-1",
            sequence: 10,
            image_sha256: "a".repeat(64),
            continuity_confirmed: false,
        },
        screen: "unknown",
        own: {
            species: null,
            current_hp: null,
            max_hp: null,
        },
        enemy: {
            species: null,
            subject_id: null,
            appearance_id: null,
            current_hp_range: null,
            last_available_reference: null,
            reference_is_stale: false,
        },
        message: {
            actor_candidate: null,
            move_candidate: null,
            message_candidate: false,
        },
        diagnostics: {
            hp_change: null,
            temporal_association: null,
        },
        diagnostic_only: true,
        formal_evidence: null,
        ...Object.fromEntries(
            SAFETY_FLAGS.map(flag => [flag, false])
        ),
    };
}

function visible() {
    const value = make();

    value.screen = "battle_command";

    value.own = {
        species: "Bronzong",
        current_hp: 100,
        max_hp: 174,
    };

    value.enemy.species = "Garchomp";
    value.enemy.subject_id = "enemy-1";
    value.enemy.appearance_id = 1;
    value.enemy.current_hp_range = [53, 55];

    return value;
}

function stale() {
    const value = visible();

    value.screen = "unknown";
    value.capture.continuity_confirmed = true;

    value.own.current_hp = null;
    value.own.max_hp = null;

    value.enemy.current_hp_range = null;
    value.enemy.reference_is_stale = true;

    value.enemy.last_available_reference = {
        battle_id: "battle-1",
        stream_id: "stream-1",
        species: "Garchomp",
        subject_id: "enemy-1",
        appearance_id: 1,
        sequence: 9,
        diagnostic_percent_range: [98, 100],
    };

    value.message = {
        actor_candidate: "own",
        move_candidate: "earthquake",
        message_candidate: true,
    };

    return value;
}

check(validateObservationEnvelope(make()));
check(validateObservationEnvelope(visible()));
check(validateObservationEnvelope(stale()));

for (const flag of SAFETY_FLAGS) {
    for (const invalid of [true, null, 0, 1, "false"]) {
        const value = make();
        value[flag] = invalid;

        reject(() => validateObservationEnvelope(value));
    }

    const missing = make();
    delete missing[flag];

    reject(() => validateObservationEnvelope(missing));
}

console.log("Authorization isolation: PASS");

for (const hp of [
    [0, 0],
    [0, 15],
    [53, 55],
    [100, 100],
]) {
    const value = visible();
    value.enemy.current_hp_range = hp;

    check(validateObservationEnvelope(value));
}

for (const hp of [
    [-1, 10],
    [0, 101],
    [55, 53],
    [true, 100],
    [NaN, 100],
    [0, Infinity],
    ["0", 100],
    [],
    [50],
    [0, 50, 100],
    Array(2),
    null,
]) {
    const value = visible();

    if (hp === null) {
        value.enemy.reference_is_stale = true;
    }

    value.enemy.current_hp_range = hp;

    reject(() => validateObservationEnvelope(value));
}

for (const screen of [
    "unknown",
    "battle_switch",
    "battle_result",
]) {
    const value = visible();
    value.screen = screen;

    reject(() => validateObservationEnvelope(value));
}

for (const invalid of [
    -1,
    true,
    1.5,
    "1",
    2 ** 53,
    Infinity,
    NaN,
]) {
    const value = make();
    value.capture.sequence = invalid;

    reject(() => validateObservationEnvelope(value));
}

for (const invalid of [
    "",
    "abc",
    "G".repeat(64),
    "a".repeat(64) + "\n",
    null,
]) {
    const value = make();
    value.capture.image_sha256 = invalid;

    reject(() => validateObservationEnvelope(value));
}

console.log("HP and capture validation: PASS");

for (const [field, invalid] of [
    ["battle_id", "foreign"],
    ["stream_id", "foreign"],
    ["species", "Tyranitar"],
    ["subject_id", "enemy-2"],
    ["appearance_id", 2],
    ["appearance_id", true],
    ["sequence", 10],
    ["sequence", 11],
    ["sequence", -1],
]) {
    const value = stale();

    value.enemy.last_available_reference[field] = invalid;

    reject(() => validateObservationEnvelope(value));
}

{
    const value = stale();
    value.capture.continuity_confirmed = false;

    reject(() => validateObservationEnvelope(value));
}

{
    const value = stale();
    value.enemy.current_hp_range = [98, 100];

    reject(() => validateObservationEnvelope(value));
}

{
    const value = visible();

    value.message.move_candidate = "earthquake";

    reject(() => validateObservationEnvelope(value));
}

{
    const value = visible();

    value.enemy.last_available_reference = {
        battle_id: "battle-1",
        stream_id: "stream-1",
        species: "Garchomp",
        subject_id: "enemy-1",
        appearance_id: 1,
        sequence: 10,
        diagnostic_percent_range: [53, 55],
    };

    check(validateObservationEnvelope(value));

    value.enemy.last_available_reference
        .diagnostic_percent_range = [98, 100];

    reject(() => validateObservationEnvelope(value));
}

console.log("Current and stale reference isolation: PASS");

for (const field of Object.keys(make())) {
    const value = make();
    delete value[field];

    reject(() => validateObservationEnvelope(value));
}

for (const field of [
    "capture",
    "own",
    "enemy",
    "message",
    "diagnostics",
]) {
    const value = make();

    value[field].unexpected = true;

    reject(() => validateObservationEnvelope(value));
}

{
    const value = make();
    value.formal_evidence = { damage: 50 };

    reject(() => validateObservationEnvelope(value));
}

{
    const value = make();
    value.diagnostics.hp_change = { damage: 50 };

    reject(() => validateObservationEnvelope(value));
}

{
    const value = make();

    Object.defineProperty(value, "screen", {
        enumerable: true,
        get() {
            throw new Error("Accessor executed");
        },
    });

    reject(() => validateObservationEnvelope(value));
}

{
    const value = make();

    Object.setPrototypeOf(value, {
        unexpected: true,
    });

    reject(() => validateObservationEnvelope(value));
}

for (const invalid of [
    "",
    "{",
    "null",
    "[]",
    "true",
    "{}",
    " ".repeat(MAX_INPUT_BYTES + 1),
]) {
    reject(() => parseObservationEnvelope(invalid));
}

reject(() => parseObservationEnvelope(null));

console.log("Malformed input rejection: PASS");

for (const value of [make(), visible(), stale()]) {
    const copy = copyObservationEnvelope(value);

    assert.deepEqual(copy, value);
    assertions++;

    check(copy !== value);
    check(copy.enemy !== value.enemy);

    copy.enemy.species = "Modified";

    check(value.enemy.species !== "Modified");
}

console.log("Copy isolation: PASS");

const benchmarkStart = performance.now();

for (let i = 0; i < 10000; i++) {
    const value = visible();

    value.capture.sequence = i;

    const encoded = JSON.stringify(value);
    const decoded = parseObservationEnvelope(encoded);

    check(decoded.capture.sequence === i);
}

const elapsed = performance.now() - benchmarkStart;

console.log("Determinism: PASS");
console.log("JSON round trips: 10000");
console.log(
    "Mean parse and validation ms:",
    (elapsed / 10000).toFixed(6)
);

console.log("Assertions:", assertions);
console.log(
    "Elapsed seconds:",
    ((performance.now() - start) / 1000).toFixed(3)
);

console.log("Node.js observation validation: PASS");
console.log("Formal inference: DISABLED");
console.log("execution_authorized: false");
console.log("ready_for_execution: false");
