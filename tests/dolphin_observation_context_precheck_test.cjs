"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
    SAFETY_FLAGS
} = require(
    "../dolphin_adapter/observation_input.cjs"
);

const bridgePath = require.resolve(
    "../dolphin_adapter/observation_strategy_bridge.cjs"
);

const fallbackPath = require.resolve(
    "../dolphin_adapter/observation_strategy_fallback.cjs"
);

const gatewayPath = require.resolve(
    "../dolphin_adapter/observation_strategy_gateway.cjs"
);

const originalBridge = require(bridgePath);
const originalFallback = require(fallbackPath);
const originalGateway = require(gatewayPath);

const ROOT = path.resolve(__dirname,"..");

const sessionPath = path.join(
    ROOT,
    "data/dolphin/live/next_turn_session.json"
);

const teamPath = path.join(
    ROOT,
    "data/dolphin/team_ai_input.json"
);

const sessionBytes = fs.readFileSync(sessionPath);
const teamBytes = fs.readFileSync(teamPath);

const session = JSON.parse(sessionBytes);
const team = JSON.parse(teamBytes);

const active = session.party[session.active];
const hp = session.enemy.hp_percent;

let checks = 0;
let evaluatorCalls = 0;

function equal(actual,expected) {
    assert.deepEqual(actual,expected);
    checks++;
}

function fixture(sequence = 1) {
    return {
        schema_version:1,
        mode:"diagnostic_observation",

        capture:{
            battle_id:"context-precheck-battle",
            stream_id:"context-precheck-stream",
            sequence,
            image_sha256:"a".repeat(64),
            continuity_confirmed:false
        },

        screen:"battle_move",

        own:{
            species:session.active,
            current_hp:active.current_hp,
            max_hp:active.max_hp
        },

        enemy:{
            species:session.enemy.species,
            subject_id:"offline-enemy-episode",
            appearance_id:1,
            current_hp_range:[hp,hp],
            last_available_reference:null,
            reference_is_stale:false
        },

        message:{
            actor_candidate:null,
            move_candidate:null,
            message_candidate:false
        },

        diagnostics:{
            hp_change:null,
            temporal_association:null
        },

        diagnostic_only:true,
        formal_evidence:null,

        ...Object.fromEntries(
            SAFETY_FLAGS.map(flag => [flag,false])
        )
    };
}

function makeContext(value) {
    const {
        continuity_confirmed,
        ...capture
    } = value.capture;

    return {
        mode:"offline_diagnostic_fixture",
        session:structuredClone(session),
        team:structuredClone(team),
        capture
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

function held(result,requirement) {
    safety(result);

    equal(result.classification,"held");
    equal(result.next_requirement,requirement);
    equal(result.diagnostic_action_candidate,null);
}

async function run() {
    const value = fixture();
    const raw = JSON.stringify(value);
    const context = makeContext(value);

    const contextBefore = structuredClone(context);

    console.log("\n=== REAL AI BASELINE ===");

    const baseline =
        await originalGateway.resolveGuardedStrategy(
            raw,context
        );

    equal(
        baseline.classification,
        "diagnostic_candidate_available"
    );

    equal(baseline.result_guard_passed,true);
    safety(baseline);

    console.log("Real AI baseline: PASS");

    const invalidCases = [
        {
            name:"live mode",
            context:{
                ...context,
                mode:"live_execution"
            },
            requirement:"review_offline_context"
        },
        {
            name:"formal inference mode",
            context:{
                ...context,
                mode:"formal_inference"
            },
            requirement:"review_offline_context"
        }
    ];

    for (const [field,wrong] of [
        ["sequence",999],
        ["battle_id","foreign-battle"],
        ["stream_id","foreign-stream"],
        ["image_sha256","b".repeat(64)]
    ]) {
        invalidCases.push({
            name:field+" mismatch",
            context:{
                ...context,
                capture:{
                    ...context.capture,
                    [field]:wrong
                }
            },
            requirement:"safe_stop"
        });

        const missing = structuredClone(context);
        delete missing.capture[field];

        invalidCases.push({
            name:field+" missing",
            context:missing,
            requirement:"safe_stop"
        });
    }

    for (const capture of [
        null,
        {},
        [],
        "invalid",
        123,
        undefined
    ]) {
        invalidCases.push({
            name:"invalid capture",
            context:{...context,capture},
            requirement:"safe_stop"
        });
    }

    const bridgeEntry = require.cache[bridgePath];
    const fallbackEntry = require.cache[fallbackPath];
    const gatewayEntry = require.cache[gatewayPath];

    try {
        bridgeEntry.exports = {
            ...originalBridge,

            evaluateOfflineObservation:
                async (...args) => {
                    evaluatorCalls++;

                    return originalBridge
                        .evaluateOfflineObservation(
                            ...args
                        );
                }
        };

        delete require.cache[fallbackPath];
        delete require.cache[gatewayPath];

        const {
            resolveStrategyFallback
        } = require(fallbackPath);

        const {
            resolveGuardedStrategy
        } = require(gatewayPath);

        console.log(
            "\n=== PRE-EVALUATION CONTEXT REJECTION ==="
        );

        for (const item of invalidCases) {
            const before = evaluatorCalls;

            const fallback =
                await resolveStrategyFallback(
                    raw,item.context
                );

            held(fallback,item.requirement);
            equal(fallback.evaluation,null);

            const result =
                await resolveGuardedStrategy(
                    raw,item.context
                );

            held(result,item.requirement);

            equal(result.result_guard_passed,false);
            equal(evaluatorCalls,before);

            if (item.requirement === "safe_stop") {
                equal(
                    fallback.evaluation_reasons.includes(
                        "offline_capture_context_mismatch"
                    ),
                    true
                );

                equal(
                    result.reasons.includes(
                        "offline_capture_context_mismatch"
                    ),
                    true
                );
            }

            console.log(item.name+": PASS");
        }

        equal(evaluatorCalls,0);

        console.log(
            "Invalid context evaluator calls: 0"
        );

        console.log(
            "\n=== NORMAL EVALUATION RECOVERY ==="
        );

        equal(
            await resolveGuardedStrategy(
                raw,context
            ),
            baseline
        );

        equal(evaluatorCalls,1);

        console.log("Normal recovery: PASS");

        console.log(
            "\n=== CONCURRENT CONTEXT ISOLATION ==="
        );

        const jobs = [];

        for (let i = 0; i < 64; i++) {
            const current = fixture(100+i);
            const ctx = makeContext(current);

            const valid = i%8 === 0;

            if (!valid) {
                ctx.capture.sequence += 1000;
            }

            jobs.push({
                valid,
                raw:JSON.stringify(current),
                context:ctx,
                sequence:current.capture.sequence
            });
        }

        const beforeConcurrent = evaluatorCalls;

        const results = await Promise.all(
            jobs.map(job =>
                resolveGuardedStrategy(
                    job.raw,job.context
                )
            )
        );

        for (let i = 0; i < jobs.length; i++) {
            const job = jobs[i];
            const result = results[i];

            safety(result);

            equal(
                result.capture.sequence,
                job.sequence
            );

            if (job.valid) {
                equal(
                    result.classification,
                    "diagnostic_candidate_available"
                );

                equal(result.result_guard_passed,true);
            } else {
                held(result,"safe_stop");
                equal(result.result_guard_passed,false);
            }
        }

        equal(
            evaluatorCalls-beforeConcurrent,
            8
        );

        console.log("Concurrent requests: 64/64 PASS");
        console.log("Valid evaluation calls: 8");
        console.log("Invalid evaluation calls: 0");

        console.log(
            "\n=== INVALID CONTEXT STRESS ==="
        );

        const invalidContext = {
            ...context,
            capture:{
                ...context.capture,
                sequence:999
            }
        };

        const expected =
            await resolveGuardedStrategy(
                raw,invalidContext
            );

        const beforeStress = evaluatorCalls;
        const timer = performance.now();

        for (let i = 0; i < 10000; i++) {
            equal(
                await resolveGuardedStrategy(
                    raw,invalidContext
                ),
                expected
            );
        }

        equal(evaluatorCalls,beforeStress);

        console.log(
            "Invalid context repetitions: 10000 PASS"
        );

        console.log(
            "Mean precheck ms:",
            (
                (performance.now()-timer)/10000
            ).toFixed(6)
        );

        equal(
            await resolveGuardedStrategy(
                raw,context
            ),
            baseline
        );

        equal(context,contextBefore);

    } finally {
        bridgeEntry.exports = originalBridge;
        require.cache[fallbackPath] = fallbackEntry;
        require.cache[gatewayPath] = gatewayEntry;
    }

    equal(require(bridgePath),originalBridge);
    equal(require(fallbackPath),originalFallback);
    equal(require(gatewayPath),originalGateway);

    equal(
        fs.readFileSync(sessionPath).equals(sessionBytes),
        true
    );

    equal(
        fs.readFileSync(teamPath).equals(teamBytes),
        true
    );

    console.log("\n=== CONTEXT PRECHECK SUMMARY ===");
    console.log("Assertions:",checks);
    console.log("Invalid context cases:",invalidCases.length);
    console.log("Invalid context evaluator calls: 0");
    console.log("Normal recovery: PASS");
    console.log("Concurrent isolation: PASS");
    console.log("Module restoration: PASS");
    console.log("Session and team integrity: PASS");
    console.log("Execution authorized: FALSE");
    console.log("BI009-6-D-R4 TEST: PASS");
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
