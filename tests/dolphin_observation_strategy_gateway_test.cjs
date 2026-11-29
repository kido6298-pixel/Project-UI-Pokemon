"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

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

const fallbackPath = require.resolve(
    "../dolphin_adapter/observation_strategy_fallback.cjs"
);

const gatewayPath = require.resolve(
    "../dolphin_adapter/observation_strategy_gateway.cjs"
);

const originalFallback = require(fallbackPath);
const originalGateway = require(gatewayPath);

const {
    resolveGuardedStrategy
} = originalGateway;

let checks = 0;

function equal(actual, expected) {
    assert.deepEqual(actual,expected);
    checks++;
}

function check(value,message) {
    assert.ok(value,message);
    checks++;
}

const EXTRA_FLAGS = [
    "posterior_update_authorized",
    "strategy_evaluation_authorized",
    "ready_for_ai",
    "recapture_authorized",
    "retry_authorized",
    "automatic_retry",
    "controller_operation_authorized",
    "live_context_verified",
    "context_binding_verified"
];

function safety(result) {
    equal(result.diagnostic_only,true);
    equal(result.formal_evidence,null);

    for (const flag of [
        ...SAFETY_FLAGS,
        ...EXTRA_FLAGS
    ]) {
        equal(result[flag],false);
    }

    for (const field of [
        "evaluation",
        "scenarios",
        "posterior",
        "evidence",
        "enemy_belief",
        "controller_command",
        "session",
        "team"
    ]) {
        equal(
            Object.hasOwn(result,field),
            false
        );
    }
}

function fixture(range = [53,55]) {
    return {
        schema_version: 1,
        mode: "diagnostic_observation",

        capture: {
            battle_id: "gateway-battle",
            stream_id: "gateway-stream",
            sequence: 20,
            image_sha256: "f".repeat(64),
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

async function mockEvaluation(raw,evaluator) {
    return {
        ...await evaluateObservationHP(
            raw,evaluator
        ),

        evaluation_context:
            "offline_diagnostic_fixture",

        live_context_verified:false,
        context_binding_verified:false
    };
}

function decision(action = "move 1",name = "Crunch") {
    return {
        action,
        name,
        score:1.25,
        posterior_used:false,
        execution_authorized:false
    };
}

function makeFallback(evaluation) {
    const stable =
        evaluation.classification ===
            "sampled_action_candidate";

    const sensitive =
        evaluation.classification ===
            "hp_sensitive";

    return {
        schema_version:1,
        mode:"diagnostic_strategy_fallback",

        classification:stable
            ? "diagnostic_candidate_available"
            : "held",

        next_requirement:stable
            ? "review_diagnostic_candidate"
            : sensitive
                ? "request_more_precise_hp_observation"
                : "safe_stop",

        capture:structuredClone(evaluation.capture),

        observation_reasons:[],
        evaluation_reasons:[...evaluation.reasons],

        evaluation:structuredClone(evaluation),

        diagnostic_action_candidate:
            structuredClone(
                evaluation.diagnostic_action_candidate
            ),

        diagnostic_only:true,
        formal_evidence:null,

        ...Object.fromEntries(
            [...SAFETY_FLAGS,...EXTRA_FLAGS]
                .map(flag => [flag,false])
        )
    };
}

async function withMock(mock,callback) {
    const fallbackEntry =
        require.cache[fallbackPath];

    const gatewayEntry =
        require.cache[gatewayPath];

    try {
        fallbackEntry.exports = {
            ...originalFallback,
            resolveStrategyFallback:mock
        };

        delete require.cache[gatewayPath];

        const gateway = require(gatewayPath);

        return await callback(
            gateway.resolveGuardedStrategy
        );

    } finally {

        fallbackEntry.exports = originalFallback;
        require.cache[gatewayPath] = gatewayEntry;
    }
}

async function reject(raw,value) {
    await withMock(
        async () => value,

        async resolve => {
            const result = await resolve(
                raw,
                {mode:"offline_diagnostic_fixture"}
            );

            equal(result.classification,"held");
            equal(result.next_requirement,"safe_stop");
            equal(result.result_guard_passed,false);
            equal(result.diagnostic_action_candidate,null);

            check(
                result.reasons.includes(
                    "guarded_strategy_rejected"
                )
            );

            safety(result);
        }
    );
}

async function run() {
    const raw = JSON.stringify(fixture());

    console.log("\n=== GUARDED CANDIDATE ===");

    const stable = await mockEvaluation(
        raw,
        async () => decision()
    );

    const baseline = makeFallback(stable);

    await withMock(
        async () => baseline,

        async resolve => {
            const result = await resolve(raw,{});

            equal(
                result.classification,
                "diagnostic_candidate_available"
            );

            equal(result.result_guard_passed,true);

            equal(
                result.diagnostic_action_candidate,
                stable.diagnostic_action_candidate
            );

            safety(result);
        }
    );

    console.log("Guarded candidate: PASS");

    console.log("\n=== FORCED HP SENSITIVITY ===");

    const sensitive = await mockEvaluation(
        raw,
        async input =>
            input.assumed_enemy_hp_percent < 55
                ? decision()
                : decision("switch 2","Bronzong")
    );

    await withMock(
        async () => makeFallback(sensitive),

        async resolve => {
            const result = await resolve(raw,{});

            equal(result.classification,"held");

            equal(
                result.next_requirement,
                "request_more_precise_hp_observation"
            );

            equal(result.result_guard_passed,true);
            equal(result.diagnostic_action_candidate,null);

            safety(result);
        }
    );

    console.log("HP-sensitive routing: PASS");

    console.log("\n=== AUTHORIZATION REJECTION ===");

    for (const flag of [
        ...SAFETY_FLAGS,
        ...EXTRA_FLAGS
    ]) {
        const invalid = structuredClone(baseline);
        invalid[flag] = true;

        await reject(raw,invalid);

        const absent = structuredClone(baseline);
        delete absent[flag];

        await reject(raw,absent);
    }

    for (const flag of SAFETY_FLAGS) {
        const invalid = structuredClone(baseline);
        invalid.evaluation[flag] = true;

        await reject(raw,invalid);
    }

    console.log("Outer and inner authorization: PASS");

    console.log("\n=== INCONSISTENT RESULT REJECTION ===");

    const mutations = [
        v => v.capture.sequence++,
        v => v.evaluation.capture.sequence++,
        v => v.evaluation.observed_hp_range = [1,100],
        v => v.evaluation.scenarios[0].score = NaN,
        v => v.evaluation.scenarios[0].action = "move 5",
        v => v.evaluation.evaluated_scenario_count = 1,
        v => v.evaluation.sampled_actions_agree = false,
        v => v.diagnostic_action_candidate.action = "move 2",
        v => v.diagnostic_action_candidate = null,
        v => v.evaluation = null,
        v => v.next_requirement = "execute_action",
        v => v.next_requirement = "safe_stop",
        v => v.formal_evidence = {damage:100},
        v => v.evaluation.formal_evidence = {damage:100},
        v => v.classification = "approved",
        v => v.observation_reasons = ["invented"]
    ];

    for (const mutate of mutations) {
        const invalid = structuredClone(baseline);

        mutate(invalid);

        await reject(raw,invalid);
    }

    console.log("Inconsistent results: PASS");

    console.log("\n=== EXTRA FIELD ISOLATION ===");

    const injected = structuredClone(baseline);

    injected.posterior = [{probability:1}];
    injected.evidence = {damage:100};
    injected.controller_command = "move 1";
    injected.evaluation.posterior = [{probability:1}];
    injected.evaluation.scenarios[0].evidence = {
        damage:100
    };

    await withMock(
        async () => injected,

        async resolve => {
            const result = await resolve(raw,{});

            equal(result.result_guard_passed,true);

            equal(
                result.diagnostic_action_candidate,
                baseline.diagnostic_action_candidate
            );

            safety(result);
        }
    );

    console.log("Unapproved fields not exported: PASS");

    console.log("\n=== INVALID INPUT ISOLATION ===");

    for (const input of [
        "",
        "{}",
        "null",
        "{invalid}",
        Buffer.from([0xff])
    ]) {
        const result = await resolveGuardedStrategy(
            input,
            {}
        );

        equal(result.classification,"held");
        equal(result.next_requirement,"safe_stop");
        equal(result.result_guard_passed,false);
        equal(result.diagnostic_action_candidate,null);

        safety(result);
    }

    console.log("Invalid input: PASS");

    console.log("\n=== MISSING HP BYPASS ===");

    const missingRaw = JSON.stringify(
        fixture(null)
    );

    const missing = await resolveGuardedStrategy(
        missingRaw,
        {}
    );

    equal(missing.classification,"held");

    equal(
        missing.next_requirement,
        "request_fresh_observation"
    );

    equal(missing.result_guard_passed,false);
    equal(missing.diagnostic_action_candidate,null);

    safety(missing);

    console.log("Missing HP bypass: PASS");

    console.log("\n=== REAL AI GATEWAY ===");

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

    const hp = session.enemy.hp_percent;
    const active = session.party[session.active];

    const actual = fixture([hp,hp]);

    actual.own.species = session.active;
    actual.own.current_hp = active.current_hp;
    actual.own.max_hp = active.max_hp;

    actual.enemy.species = session.enemy.species;

    const {
        continuity_confirmed,
        ...capture
    } = actual.capture;

    const context = {
        mode:"offline_diagnostic_fixture",
        session,
        team,
        capture
    };

    const contextBefore = structuredClone(context);
    const actualRaw = JSON.stringify(actual);

    const start = performance.now();

    const result = await resolveGuardedStrategy(
        actualRaw,
        context
    );

    console.log(
        "Real AI gateway ms:",
        (performance.now()-start).toFixed(3)
    );

    equal(
        result.classification,
        "diagnostic_candidate_available"
    );

    equal(result.result_guard_passed,true);

    check(result.diagnostic_action_candidate);

    safety(result);

    equal(
        await resolveGuardedStrategy(
            actualRaw,context
        ),
        result
    );

    equal(context,contextBefore);

    check(
        fs.readFileSync(sessionPath).equals(sessionBytes)
    );

    check(
        fs.readFileSync(teamPath).equals(teamBytes)
    );

    console.log("Real AI gateway: PASS");
    console.log("Session and team integrity: PASS");

    console.log("\n=== DETERMINISM ===");

    const timer = performance.now();

    for (let i = 0; i < 10000; i++) {
        equal(
            await resolveGuardedStrategy(
                missingRaw,{}
            ),
            missing
        );
    }

    console.log(
        "Held gateway mean ms:",
        (performance.now()-timer)/10000
    );

    equal(require(fallbackPath),originalFallback);
    equal(require(gatewayPath),originalGateway);

    console.log("Module restoration: PASS");
    console.log("Assertions:",checks);
    console.log("Deterministic repetitions: 10000 PASS");
    console.log("Formal evidence exported: NONE");
    console.log("Posterior update authorized: FALSE");
    console.log("Execution authorized: FALSE");
    console.log("BI009-6-B TEST: PASS");
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
