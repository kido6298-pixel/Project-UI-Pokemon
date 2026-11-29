"use strict";

const assert = require("node:assert/strict");

const {
    SAFETY_FLAGS
} = require(
    "../dolphin_adapter/observation_input.cjs"
);

const {
    buildHPScenarios,
    evaluateObservationHP
} = require(
    "../dolphin_adapter/observation_hp_strategy.cjs"
);

let checks = 0;

function equal(actual, expected) {
    assert.deepEqual(actual, expected);
    checks++;
}

function check(value) {
    assert.ok(value);
    checks++;
}

function fixture(range = [53,55]) {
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

function safety(result) {
    equal(result.diagnostic_only,true);
    equal(result.formal_evidence,null);

    for (const flag of SAFETY_FLAGS) {
        equal(result[flag],false);
    }

    for (const flag of [
        "full_range_coverage_verified",
        "actual_hp_verified",
        "posterior_update_authorized",
        "strategy_evaluation_authorized",
        "ready_for_ai"
    ]) {
        equal(result[flag],false);
    }
}

function decision(action = "move 1", name = "Crunch") {
    return {
        action,
        name,
        score: 1.25,
        execution_authorized: false,
        posterior_used: false
    };
}

async function run() {
    console.log("\n=== HP SCENARIO GENERATION ===");

    equal(
        buildHPScenarios([53,55]).map(
            s => s.effective_hp_percent
        ),
        [53,54,55]
    );

    equal(
        buildHPScenarios([100,100]).length,
        1
    );

    equal(
        buildHPScenarios([53.1,53.4]).length,
        1
    );

    equal(
        buildHPScenarios([1,100]).length,
        3
    );

    for (const invalid of [
        null,[],[0,10],[-1,5],
        [55,53],[90,101],
        [NaN,100],[1,Infinity]
    ]) {
        assert.throws(
            () => buildHPScenarios(invalid)
        );
        checks++;
    }

    console.log("HP sampling and deduplication: PASS");

    const original = fixture();
    const raw = JSON.stringify(original);

    let calls = [];

    const stableEvaluator = async input => {
        calls.push(input.assumed_enemy_hp_percent);

        equal(input.execution_authorized,false);
        equal(input.diagnostic_only,true);

        return decision();
    };

    console.log("\n=== STABLE ACTION ===");

    const stable = await evaluateObservationHP(
        raw,stableEvaluator
    );

    equal(calls,[53,54,55]);

    equal(
        stable.classification,
        "sampled_action_candidate"
    );

    equal(stable.sampled_actions_agree,true);
    equal(stable.evaluated_scenario_count,3);
    equal(stable.evaluation_attempt_count,3);

    equal(
        stable.diagnostic_action_candidate.action,
        "move 1"
    );

    safety(stable);

    console.log("Sampled action agreement: PASS");

    console.log("\n=== HP SENSITIVE ACTION ===");

    const sensitive = await evaluateObservationHP(
        raw,
        async input => input.assumed_enemy_hp_percent < 55
            ? decision()
            : decision("switch 2","Bronzong")
    );

    equal(sensitive.classification,"hp_sensitive");
    equal(sensitive.sampled_actions_agree,false);
    equal(sensitive.diagnostic_action_candidate,null);
    safety(sensitive);

    console.log("Disagreement held: PASS");

    console.log("\n=== MISSING HP ISOLATION ===");

    calls = [];

    const missing = fixture(null);

    const held = await evaluateObservationHP(
        JSON.stringify(missing),
        stableEvaluator
    );

    equal(held.classification,"held");
    equal(held.evaluated_scenario_count,0);
    equal(calls.length,0);
    equal(held.diagnostic_action_candidate,null);
    safety(held);

    const stale = fixture(null);

    stale.capture.continuity_confirmed = true;
    stale.enemy.reference_is_stale = true;

    stale.enemy.last_available_reference = {
        battle_id: stale.capture.battle_id,
        stream_id: stale.capture.stream_id,
        species: stale.enemy.species,
        subject_id: stale.enemy.subject_id,
        appearance_id: stale.enemy.appearance_id,
        sequence: 19,
        diagnostic_percent_range: [98,100]
    };

    const staleResult = await evaluateObservationHP(
        JSON.stringify(stale),
        stableEvaluator
    );

    equal(staleResult.classification,"held");
    equal(calls.length,0);
    safety(staleResult);

    console.log("Missing and stale HP isolation: PASS");

    console.log("\n=== FAILURE ISOLATION ===");

    for (const invalid of [
        null,
        {},
        {...decision(),score:NaN},
        {...decision(),action:"move 5"},
        {...decision(),execution_authorized:true},
        {...decision(),posterior_used:true}
    ]) {
        const result = await evaluateObservationHP(
            raw,async () => invalid
        );

        equal(result.classification,"held");
        equal(result.diagnostic_action_candidate,null);
        equal(result.evaluated_scenario_count,0);
        safety(result);
    }

    const partial = await evaluateObservationHP(
        raw,
        async input => {
            if (input.assumed_enemy_hp_percent === 54) {
                throw new Error("Injected failure");
            }

            return decision();
        }
    );

    equal(partial.classification,"held");
    equal(partial.evaluated_scenario_count,1);
    equal(partial.evaluation_attempt_count,2);
    equal(partial.diagnostic_action_candidate,null);
    safety(partial);

    const absent = await evaluateObservationHP(raw);

    equal(absent.classification,"held");
    equal(absent.evaluated_scenario_count,0);
    safety(absent);

    console.log("Evaluator failure isolation: PASS");

    console.log("\n=== COPY ISOLATION ===");

    const copied = await evaluateObservationHP(
        raw,
        async input => {
            input.enemy.hp_percent_range[0] = 0;
            input.capture.sequence = 999;
            return decision();
        }
    );

    equal(copied.observed_hp_range,[53,55]);
    equal(copied.capture.sequence,20);
    equal(JSON.stringify(original),raw);

    console.log("Input copy isolation: PASS");

    console.log("\n=== DETERMINISM ===");

    const start = performance.now();

    const expected = await evaluateObservationHP(
        raw,async () => decision()
    );

    for (let i = 0; i < 10000; i++) {
        equal(
            await evaluateObservationHP(
                raw,async () => decision()
            ),
            expected
        );
    }

    const elapsed = performance.now() - start;

    console.log("Deterministic repetitions: 10000 PASS");
    console.log("Mean evaluation wrapper ms:",elapsed/10000);
    console.log("Assertions:",checks);
    console.log("Real strategy AI: NOT_CONNECTED");
    console.log("Mock evaluator tests: PASS");
    console.log("Formal inference: DISABLED");
    console.log("execution_authorized: false");
    console.log("ready_for_execution: false");
    console.log("BI009-5-C-2 TEST: PASS");
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
