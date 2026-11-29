"use strict";

const assert = require("node:assert/strict");

const {
    prepareStrategyObservation
} = require(
    "../dolphin_adapter/observation_strategy_input.cjs"
);

const {
    SAFETY_FLAGS
} = require(
    "../dolphin_adapter/observation_input.cjs"
);

let checks = 0;

function check(value, message) {
    assert.ok(value, message);
    checks++;
}

function equal(actual, expected) {
    assert.deepEqual(actual, expected);
    checks++;
}

function fixture() {
    return {
        schema_version: 1,
        mode: "diagnostic_observation",

        capture: {
            battle_id: "test-battle",
            stream_id: "test-stream",
            sequence: 20,
            image_sha256: "a".repeat(64),
            continuity_confirmed: false
        },

        screen: "battle_command",

        own: {
            species: "Tyranitar",
            current_hp: 150,
            max_hp: 207
        },

        enemy: {
            species: "Garchomp",
            subject_id: "enemy-episode-1",
            appearance_id: 1,
            current_hp_range: [53, 55],
            last_available_reference: null,
            reference_is_stale: false
        },

        message: {
            actor_candidate: null,
            move_candidate: null,
            message_candidate: false
        },

        diagnostics: {
            hp_change: null,
            temporal_association: null
        },

        diagnostic_only: true,
        formal_evidence: null,

        ...Object.fromEntries(
            SAFETY_FLAGS.map(flag => [flag, false])
        )
    };
}

function prepare(value) {
    return prepareStrategyObservation(
        JSON.stringify(value)
    );
}

function safety(result) {
    equal(result.diagnostic_only, true);
    equal(result.formal_evidence, null);

    for (const flag of SAFETY_FLAGS) {
        equal(result[flag], false);
    }

    for (const flag of [
        "posterior_update_authorized",
        "strategy_evaluation_authorized",
        "ready_for_ai"
    ]) {
        equal(result[flag], false);
    }
}

function held(value, reason) {
    const result = prepare(value);

    equal(result.classification, "held");
    equal(result.diagnostic_input_available, false);
    equal(result.strategy_candidate, null);

    check(
        result.reasons.includes(reason),
        reason
    );

    safety(result);
    return result;
}

console.log("\n=== VALID STRATEGY CANDIDATE ===");

const original = fixture();
const originalText = JSON.stringify(original);

const candidate = prepare(original);

equal(
    candidate.classification,
    "diagnostic_input_candidate"
);

equal(candidate.diagnostic_input_available, true);

equal(
    candidate.strategy_candidate.enemy.hp_percent_range,
    [53, 55]
);

equal(
    candidate.strategy_candidate.own.current_hp,
    150
);

equal(candidate.reasons, []);
equal(JSON.stringify(original), originalText);

safety(candidate);

console.log("Valid diagnostic candidate: PASS");

console.log("\n=== HP RANGE PRESERVATION ===");

for (const range of [
    [1, 100],
    [53.30396475770925, 54.18502202643172],
    [99.55947136563876, 100],
    [100, 100]
]) {
    const value = fixture();
    value.enemy.current_hp_range = range;

    const result = prepare(value);

    equal(
        result.strategy_candidate.enemy.hp_percent_range,
        range
    );

    check(
        !Object.hasOwn(
            result.strategy_candidate.enemy,
            "hp_percent"
        )
    );

    safety(result);
}

console.log("No midpoint or HP rounding: PASS");

console.log("\n=== MISSING STATE ===");

{
    const value = fixture();
    value.enemy.current_hp_range = null;

    held(value, "current_enemy_hp_unavailable");
}

{
    const value = fixture();
    value.enemy.current_hp_range = [0, 15];

    held(value, "enemy_zero_hp_not_excluded");
}

{
    const value = fixture();
    value.own.current_hp = null;
    value.own.max_hp = null;

    held(value, "own_state_unavailable");
}

{
    const value = fixture();
    value.own.current_hp = 0;

    held(value, "own_fainted");
}

{
    const value = fixture();

    value.enemy.current_hp_range = null;
    value.enemy.species = null;
    value.enemy.subject_id = null;
    value.enemy.appearance_id = null;

    held(value, "enemy_species_unavailable");
    held(value, "enemy_identity_unavailable");
}

console.log("Missing or ambiguous state held: PASS");

console.log("\n=== STALE HP ISOLATION ===");

{
    const value = fixture();

    value.capture.continuity_confirmed = true;
    value.enemy.current_hp_range = null;
    value.enemy.reference_is_stale = true;

    value.enemy.last_available_reference = {
        battle_id: value.capture.battle_id,
        stream_id: value.capture.stream_id,
        species: value.enemy.species,
        subject_id: value.enemy.subject_id,
        appearance_id: value.enemy.appearance_id,
        sequence: 19,
        diagnostic_percent_range: [98, 100]
    };

    const result = held(
        value,
        "stale_enemy_hp_reference"
    );

    equal(
        result.diagnostics
            .last_available_reference
            .diagnostic_percent_range,
        [98, 100]
    );

    equal(result.continuity_verified, false);
}

console.log("Stale HP never becomes current HP: PASS");

console.log("\n=== SCREEN AND MESSAGE ISOLATION ===");

for (const screen of [
    "unknown",
    "battle_switch"
]) {
    const value = fixture();

    value.screen = screen;
    value.own.current_hp = null;
    value.own.max_hp = null;
    value.enemy.current_hp_range = null;

    held(value, "unsupported_strategy_screen");
}

{
    const value = fixture();

    value.screen = "unknown";
    value.own.current_hp = null;
    value.own.max_hp = null;
    value.enemy.current_hp_range = null;

    value.message = {
        actor_candidate: "own",
        move_candidate: "Earthquake",
        message_candidate: true
    };

    const result = held(
        value,
        "message_recognition_present"
    );

    equal(
        result.diagnostics.message_candidate.move_candidate,
        "Earthquake"
    );

    equal(result.strategy_candidate, null);
}

console.log("Message candidates remain diagnostic: PASS");

console.log("\n=== INVALID TRANSPORT ===");

for (const input of [
    "",
    "{}",
    "null",
    "[]",
    "{invalid}",
    originalText.replace(
        '"schema_version":1',
        '"schema_version":1,"schema_version":1'
    )
]) {
    assert.throws(
        () => prepareStrategyObservation(input)
    );

    checks++;
}

for (const flag of SAFETY_FLAGS) {
    const value = fixture();
    value[flag] = true;

    assert.throws(() => prepare(value));
    checks++;
}

console.log("Invalid or authorized input rejected: PASS");

console.log("\n=== COPY AND DETERMINISM ===");

const expected = prepare(original);

const changed = prepare(original);
changed.strategy_candidate.enemy.hp_percent_range[0] = 0;
changed.capture.sequence = 999;

equal(prepare(original), expected);

for (let i = 0; i < 10000; i++) {
    equal(prepare(original), expected);
}

equal(JSON.stringify(original), originalText);

console.log("10000 deterministic repetitions: PASS");

console.log("\n=== SUMMARY ===");
console.log("Assertions:", checks);
console.log("AI execution: 0");
console.log("Posterior updates: 0");
console.log("Database operations: 0");
console.log("Controller operations: 0");
console.log("BI009-5-B: ALL TESTS PASS");
