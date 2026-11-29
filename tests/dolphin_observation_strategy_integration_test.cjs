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

const bridgePath = require.resolve(
    "../dolphin_adapter/observation_strategy_bridge.cjs"
);

const fallbackPath = require.resolve(
    "../dolphin_adapter/observation_strategy_fallback.cjs"
);

const originalBridge = require(bridgePath);
const originalFallback = require(fallbackPath);

let checks = 0;
let evaluationCalls = 0;

function equal(actual, expected) {
    assert.deepEqual(actual, expected);
    checks++;
}

function check(value, message) {
    assert.ok(value, message);
    checks++;
}

function fixture() {
    return {
        schema_version: 1,
        mode: "diagnostic_observation",

        capture: {
            battle_id: "integration-battle",
            stream_id: "integration-stream",
            sequence: 20,
            image_sha256: "c".repeat(64),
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
            current_hp_range: [53,55],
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

const {
    continuity_confirmed: fixtureContinuity,
    ...fixtureCapture
} = fixture().capture;

const context = {
    mode: "offline_diagnostic_fixture",
    capture: fixtureCapture
};

function decision(action = "move 1", name = "Crunch") {
    return {
        action,
        name,
        score: 1.25,
        execution_authorized: false,
        posterior_used: false
    };
}

function safety(result) {
    equal(result.diagnostic_only,true);
    equal(result.formal_evidence,null);

    for (const flag of [
        ...SAFETY_FLAGS,
        "posterior_update_authorized",
        "strategy_evaluation_authorized",
        "ready_for_ai",
        "recapture_authorized",
        "retry_authorized",
        "automatic_retry",
        "controller_operation_authorized",
        "live_context_verified",
        "context_binding_verified"
    ]) {
        equal(result[flag],false);
    }
}

async function withMock(mock, callback) {
    const bridgeEntry = require.cache[bridgePath];
    const fallbackEntry = require.cache[fallbackPath];

    try {
        bridgeEntry.exports = {
            ...originalBridge,

            evaluateOfflineObservation: async (...args) => {
                evaluationCalls++;
                return mock(...args);
            }
        };

        delete require.cache[fallbackPath];

        const {
            resolveStrategyFallback
        } = require(fallbackPath);

        return await callback(resolveStrategyFallback);

    } finally {
        bridgeEntry.exports = originalBridge;
        require.cache[fallbackPath] = fallbackEntry;
    }
}

async function simulatedEvaluation(input, evaluator) {
    const result = await evaluateObservationHP(
        input,
        evaluator
    );

    return {
        ...result,
        evaluation_context: "offline_diagnostic_fixture",
        live_context_verified: false,
        context_binding_verified: false
    };
}

async function run() {
    const value = fixture();
    const raw = JSON.stringify(value);
    const contextBefore = structuredClone(context);

    console.log("\n=== STABLE ACTION INTEGRATION ===");

    await withMock(
        input => simulatedEvaluation(
            input,
            async () => decision()
        ),

        async resolve => {
            const result = await resolve(raw,context);

            equal(
                result.classification,
                "diagnostic_candidate_available"
            );

            equal(
                result.next_requirement,
                "review_diagnostic_candidate"
            );

            equal(
                result.evaluation.evaluated_scenario_count,
                3
            );

            equal(
                result.diagnostic_action_candidate.action,
                "move 1"
            );

            safety(result);
        }
    );

    console.log("Stable action routing: PASS");

    console.log("\n=== FORCED HP SENSITIVITY ===");

    await withMock(
        input => simulatedEvaluation(
            input,
            async scenario => {
                return scenario.assumed_enemy_hp_percent < 55
                    ? decision()
                    : decision("switch 2","Bronzong");
            }
        ),

        async resolve => {
            const result = await resolve(raw,context);

            equal(result.classification,"held");

            equal(
                result.next_requirement,
                "request_more_precise_hp_observation"
            );

            equal(
                result.evaluation.classification,
                "hp_sensitive"
            );

            equal(
                result.evaluation.evaluated_scenario_count,
                3
            );

            equal(result.diagnostic_action_candidate,null);
            safety(result);
        }
    );

    console.log("Forced HP-sensitive routing: PASS");

    console.log("\n=== PARTIAL EVALUATION FAILURE ===");

    await withMock(
        input => simulatedEvaluation(
            input,
            async scenario => {
                if (
                    scenario.assumed_enemy_hp_percent === 54
                ) {
                    throw new Error("Injected failure");
                }

                return decision();
            }
        ),

        async resolve => {
            const result = await resolve(raw,context);

            equal(result.classification,"held");
            equal(result.next_requirement,"safe_stop");
            equal(result.diagnostic_action_candidate,null);

            equal(
                result.evaluation.evaluated_scenario_count,
                1
            );

            equal(
                result.evaluation.evaluation_attempt_count,
                2
            );

            safety(result);
        }
    );

    console.log("Partial failure isolation: PASS");

    console.log("\n=== UNSAFE RESULT REJECTION ===");

    const baseline = await simulatedEvaluation(
        raw,
        async () => decision()
    );

    const unsafeFlags = [
        ...SAFETY_FLAGS,
        "posterior_update_authorized",
        "strategy_evaluation_authorized",
        "ready_for_ai",
        "live_context_verified",
        "context_binding_verified"
    ];

    for (const flag of unsafeFlags) {
        await withMock(
            async () => ({
                ...structuredClone(baseline),
                [flag]: true
            }),

            async resolve => {
                const result = await resolve(raw,context);

                equal(result.classification,"held");
                equal(result.next_requirement,"safe_stop");
                equal(result.evaluation,null);
                equal(result.diagnostic_action_candidate,null);

                check(
                    result.evaluation_reasons.includes(
                        "evaluation_failed_or_unsafe"
                    )
                );

                safety(result);
            }
        );
    }

    for (const invalid of [
        null,
        {},
        {...baseline,diagnostic_only:false},
        {...baseline,formal_evidence:{damage:100}}
    ]) {
        await withMock(
            async () => invalid,

            async resolve => {
                const result = await resolve(raw,context);

                equal(result.classification,"held");
                equal(result.next_requirement,"safe_stop");
                equal(result.evaluation,null);
                equal(result.diagnostic_action_candidate,null);

                safety(result);
            }
        );
    }

    console.log(
        "Unsafe result cases:",
        unsafeFlags.length + 4
    );

    console.log("Unsafe result rejection: PASS");

    console.log("\n=== INVALID CANDIDATE STATE ===");

    for (const invalid of [
        {...baseline,sampled_actions_agree:false},
        {...baseline,evaluated_scenario_count:0},
        {...baseline,evaluated_scenario_count:4},
        {...baseline,diagnostic_action_candidate:null}
    ]) {
        await withMock(
            async () => invalid,

            async resolve => {
                const result = await resolve(raw,context);

                equal(result.classification,"held");
                equal(result.next_requirement,"safe_stop");
                equal(result.diagnostic_action_candidate,null);
                safety(result);
            }
        );
    }

    console.log("Invalid candidate state: PASS");

    console.log("\n=== NO EVALUATION ON HELD INPUT ===");

    const negatives = [
        {
            requirement: "request_fresh_observation",
            mutate(v) {
                v.enemy.current_hp_range = null;
            }
        },
        {
            requirement: "request_fresh_observation",
            mutate(v) {
                v.enemy.current_hp_range = [0,15];
            }
        },
        {
            requirement: "revalidate_identity",
            mutate(v) {
                v.enemy.current_hp_range = null;
                v.enemy.subject_id = null;
                v.enemy.appearance_id = null;
            }
        },
        {
            requirement: "review_replacement_state",
            mutate(v) {
                v.own.current_hp = 0;
            }
        },
        {
            requirement: "wait_for_stable_screen",
            mutate(v) {
                v.screen = "unknown";
                v.own.current_hp = null;
                v.own.max_hp = null;
                v.enemy.current_hp_range = null;

                v.message = {
                    actor_candidate: "enemy",
                    move_candidate: "Crunch",
                    message_candidate: true
                };
            }
        },
        {
            requirement: "request_fresh_observation",
            mutate(v) {
                v.capture.continuity_confirmed = true;
                v.enemy.current_hp_range = null;
                v.enemy.reference_is_stale = true;

                v.enemy.last_available_reference = {
                    battle_id: v.capture.battle_id,
                    stream_id: v.capture.stream_id,
                    species: v.enemy.species,
                    subject_id: v.enemy.subject_id,
                    appearance_id: v.enemy.appearance_id,
                    sequence: 19,
                    diagnostic_percent_range: [98,100]
                };
            }
        }
    ];

    const beforeCalls = evaluationCalls;

    await withMock(
        async () => {
            throw new Error("Evaluator must not run");
        },

        async resolve => {
            for (const item of negatives) {
                const invalid = fixture();

                item.mutate(invalid);

                const result = await resolve(
                    JSON.stringify(invalid),
                    context
                );

                equal(result.classification,"held");
                equal(result.next_requirement,item.requirement);
                equal(result.evaluation,null);
                equal(result.diagnostic_action_candidate,null);

                safety(result);
            }

            const invalidContext = await resolve(
                raw,
                {mode:"live_execution"}
            );

            equal(
                invalidContext.next_requirement,
                "review_offline_context"
            );

            equal(invalidContext.evaluation,null);
            safety(invalidContext);
        }
    );

    equal(evaluationCalls,beforeCalls);

    console.log("Held input evaluator calls: 0");
    console.log("Evaluation bypass: PASS");

    console.log("\n=== COPY AND MODULE RESTORATION ===");

    await withMock(
        async () => baseline,

        async resolve => {
            const first = await resolve(raw,context);
            const second = await resolve(raw,context);

            equal(first,second);

            first.diagnostic_action_candidate.action =
                "changed";

            first.evaluation.scenarios[0].score = -999;

            const third = await resolve(raw,context);

            equal(third,second);
        }
    );

    equal(JSON.stringify(value),raw);
    equal(context,contextBefore);

    equal(require(bridgePath),originalBridge);
    equal(require(fallbackPath),originalFallback);

    console.log("Input integrity: PASS");
    console.log("Module restoration: PASS");

    console.log("\n=== INTEGRATION SUMMARY ===");
    console.log("Assertions:",checks);
    console.log("Mock evaluation calls:",evaluationCalls);
    console.log("Forced HP-sensitive branch: PASS");
    console.log("Partial evaluation failure: PASS");
    console.log("Unsafe result isolation: PASS");
    console.log("Held input evaluator calls: 0");
    console.log("Automatic retry: DISABLED");
    console.log("Automatic recapture: DISABLED");
    console.log("Formal inference: DISABLED");
    console.log("Execution authorized: FALSE");
    console.log("BI009-5-E INTEGRATION TEST: PASS");
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
