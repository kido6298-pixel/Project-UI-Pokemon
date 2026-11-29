"use strict";

const assert = require("node:assert/strict");

const {
    SAFETY_FLAGS
} = require(
    "../dolphin_adapter/observation_input.cjs"
);

const {
    evaluateObservationHP
} = require(
    "../dolphin_adapter/observation_hp_strategy.cjs"
);

const {
    validateStrategyResult,
    inspectStrategyResult
} = require(
    "../dolphin_adapter/observation_strategy_result_guard.cjs"
);

let checks = 0;

function equal(actual, expected) {
    assert.deepEqual(actual, expected);
    checks++;
}

function fixture(range = [53,55]) {
    return {
        schema_version: 1,
        mode: "diagnostic_observation",

        capture: {
            battle_id: "guard-battle",
            stream_id: "guard-stream",
            sequence: 20,
            image_sha256: "d".repeat(64),
            continuity_confirmed: false
        },

        screen: "battle_move",

        own: {
            species: "Tyranitar",
            current_hp: 150,
            max_hp: 207
        },

        enemy: {
            species: "Garchomp",
            subject_id: "enemy-episode-1",
            appearance_id: 1,
            current_hp_range: range,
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
            SAFETY_FLAGS.map(flag => [flag,false])
        )
    };
}

function decision(
    action = "move 1",
    name = "Crunch",
    score = 1.25
) {
    return {
        action,
        name,
        score,
        execution_authorized: false,
        posterior_used: false
    };
}

async function evaluate(input, evaluator) {
    return {
        ...await evaluateObservationHP(input,evaluator),
        evaluation_context: "offline_diagnostic_fixture",
        live_context_verified: false,
        context_binding_verified: false
    };
}

function reject(input, result) {
    assert.throws(
        () => validateStrategyResult(input,result)
    );

    checks++;

    const inspected = inspectStrategyResult(
        input,result
    );

    equal(inspected.valid,false);
    equal(inspected.result,null);
    equal(inspected.formal_evidence,null);
    equal(inspected.execution_authorized,false);
    equal(inspected.ready_for_execution,false);
}

async function run() {
    const raw = JSON.stringify(fixture());

    console.log("\n=== VALID RESULT CLASSES ===");

    const stable = await evaluate(
        raw,
        async () => decision()
    );

    equal(
        validateStrategyResult(raw,stable),
        true
    );

    const sensitive = await evaluate(
        raw,
        async scenario =>
            scenario.assumed_enemy_hp_percent < 55
                ? decision()
                : decision("switch 2","Bronzong")
    );

    equal(
        validateStrategyResult(raw,sensitive),
        true
    );

    const partial = await evaluate(
        raw,
        async scenario => {
            if (
                scenario.assumed_enemy_hp_percent === 54
            ) {
                throw new Error("Injected failure");
            }

            return decision();
        }
    );

    equal(
        validateStrategyResult(raw,partial),
        true
    );

    const unavailable = await evaluate(raw);

    equal(
        validateStrategyResult(raw,unavailable),
        true
    );

    const missingRaw = JSON.stringify(fixture(null));

    const missing = await evaluate(
        missingRaw,
        async () => decision()
    );

    equal(
        validateStrategyResult(missingRaw,missing),
        true
    );

    console.log("Five valid result classes: PASS");

    console.log("\n=== SAFETY FLAG REJECTION ===");

    for (const flag of [
        ...SAFETY_FLAGS,
        "full_range_coverage_verified",
        "actual_hp_verified",
        "posterior_update_authorized",
        "strategy_evaluation_authorized",
        "ready_for_ai",
        "live_context_verified",
        "context_binding_verified"
    ]) {
        reject(raw,{
            ...structuredClone(stable),
            [flag]:true
        });

        const absent = structuredClone(stable);
        delete absent[flag];

        reject(raw,absent);
    }

    console.log("True or missing safety flags: PASS");

    console.log("\n=== RESULT CONSISTENCY REJECTION ===");

    const mutations = [
        v => v.schema_version = 2,
        v => v.mode = "live_execution",
        v => v.evaluation_context = "live_execution",
        v => v.diagnostic_only = false,
        v => v.formal_evidence = {damage:100},
        v => v.capture.sequence++,
        v => v.capture.battle_id = "foreign",
        v => v.capture.stream_id = "foreign",
        v => v.capture.image_sha256 = "e".repeat(64),
        v => v.observed_hp_range = [1,100],
        v => v.observed_hp_range = null,
        v => v.evaluated_scenario_count = 0,
        v => v.evaluated_scenario_count = 2.5,
        v => v.evaluation_attempt_count = 0,
        v => v.evaluation_attempt_count = 4,
        v => v.scenarios.reverse(),
        v => v.scenarios.pop(),
        v => v.scenarios[0].effective_hp_percent = 99,
        v => v.scenarios[0].sampled_hp_percentages = [99],
        v => v.scenarios[0].action = "move 5",
        v => v.scenarios[0].name = "",
        v => v.scenarios[0].score = NaN,
        v => v.scenarios[0].score = Infinity,
        v => v.scenarios[0].action = "switch 2",
        v => v.sampled_actions_agree = false,
        v => v.diagnostic_action_candidate = null,
        v => v.diagnostic_action_candidate.action = "move 2",
        v => v.diagnostic_action_candidate.name = "Earthquake",
        v => v.diagnostic_action_candidate.minimum_sampled_score = -999,
        v => v.diagnostic_action_candidate.maximum_sampled_score = 999,
        v => v.classification = "hp_sensitive",
        v => v.classification = "held",
        v => v.classification = "approved",
        v => v.reasons = null,
        v => v.reasons = [null]
    ];

    for (const mutate of mutations) {
        const invalid = structuredClone(stable);
        mutate(invalid);

        reject(raw,invalid);
    }

    reject(missingRaw,stable);
    reject(raw,null);
    reject(raw,{});

    console.log(
        "Structural mutations rejected:",
        mutations.length + 3
    );

    console.log("Result consistency: PASS");

    console.log("\n=== HP SENSITIVE CONSISTENCY ===");

    reject(raw,{
        ...sensitive,
        sampled_actions_agree:true
    });

    reject(raw,{
        ...sensitive,
        diagnostic_action_candidate:
            stable.diagnostic_action_candidate
    });

    reject(raw,{
        ...sensitive,
        reasons:[]
    });

    console.log("HP-sensitive candidate isolation: PASS");

    console.log("\n=== PARTIAL FAILURE CONSISTENCY ===");

    reject(raw,{
        ...partial,
        diagnostic_action_candidate:
            stable.diagnostic_action_candidate
    });

    reject(raw,{
        ...partial,
        evaluation_attempt_count:3
    });

    console.log("Partial evaluation isolation: PASS");

    console.log("\n=== COPY ISOLATION ===");

    const original = structuredClone(stable);

    const inspected = inspectStrategyResult(
        raw,stable
    );

    equal(inspected.valid,true);
    equal(inspected.result,stable);

    inspected.result.scenarios[0].score = -999;

    equal(stable,original);

    console.log("Output copy isolation: PASS");

    console.log("\n=== DETERMINISM ===");

    const start = performance.now();

    for (let i = 0; i < 10000; i++) {
        equal(
            validateStrategyResult(raw,stable),
            true
        );
    }

    console.log(
        "Mean validation ms:",
        (performance.now()-start)/10000
    );

    console.log("Assertions:",checks);
    console.log("Deterministic repetitions: 10000 PASS");
    console.log("Formal inference: DISABLED");
    console.log("Execution authorized: FALSE");
    console.log("BI009-6-A TEST: PASS");
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
