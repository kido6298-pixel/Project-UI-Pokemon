"use strict";

const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");

const {
    SAFETY_FLAGS
} = require(
    "../dolphin_adapter/observation_input.cjs"
);

const {
    validateSession,
    buildRequest,
    evaluate
} = require(
    "../dolphin_adapter/next_turn_decision.js"
);

const {
    getActions
} = require("../src/actions");

const {
    evaluateOfflineObservation
} = require(
    "../dolphin_adapter/observation_strategy_bridge.cjs"
);

const ROOT = path.resolve(__dirname, "..");

const sessionPath = path.join(
    ROOT,
    "data/dolphin/live/next_turn_session.json"
);

const teamPath = path.join(
    ROOT,
    "data/dolphin/team_ai_input.json"
);

let checks = 0;

function equal(actual, expected) {
    assert.deepEqual(actual, expected);
    checks++;
}

function check(value, message) {
    assert.ok(value, message);
    checks++;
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
        "ready_for_ai",
        "full_range_coverage_verified",
        "live_context_verified",
        "context_binding_verified"
    ]) {
        equal(result[flag], false);
    }
}

async function run() {
    console.log("\n=== OFFLINE FIXTURE VALIDATION ===");

    check(
        fs.existsSync(sessionPath),
        "Saved next-turn session missing"
    );

    check(
        fs.existsSync(teamPath),
        "Saved team input missing"
    );

    const sessionBytes = fs.readFileSync(sessionPath);
    const teamBytes = fs.readFileSync(teamPath);

    const session = JSON.parse(sessionBytes);
    const team = JSON.parse(teamBytes);

    validateSession(session);

    const request = buildRequest(session, team);
    const legalActions = getActions(request);

    check(legalActions.length > 0);

    const active = session.party[session.active];
    const hp = session.enemy.hp_percent;

    const capture = {
        battle_id: "offline-fixture-battle",
        stream_id: "offline-fixture-stream",
        sequence: 1,
        image_sha256: "a".repeat(64)
    };

    const context = {
        mode: "offline_diagnostic_fixture",
        session,
        team,
        capture
    };

    const contextBefore = structuredClone(context);

    function fixture(range) {
        return {
            schema_version: 1,
            mode: "diagnostic_observation",

            capture: {
                ...capture,
                continuity_confirmed: false
            },

            screen: "battle_move",

            own: {
                species: session.active,
                current_hp: active.current_hp,
                max_hp: active.max_hp
            },

            enemy: {
                species: session.enemy.species,
                subject_id: "offline-enemy-episode",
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

    console.log("Own species:",session.active);
    console.log("Enemy species:",session.enemy.species);
    console.log("Fixture enemy HP:",hp);
    console.log("Legal actions:",legalActions);

    console.log("\n=== BASELINE AI COMPARISON ===");

    const baseline = await evaluate(
        structuredClone(session),
        structuredClone(team)
    );

    const point = await evaluateOfflineObservation(
        JSON.stringify(fixture([hp,hp])),
        context
    );

    equal(point.classification,"sampled_action_candidate");
    equal(point.evaluated_scenario_count,1);

    equal(
        point.diagnostic_action_candidate.action,
        baseline.decision.action
    );

    equal(
        point.diagnostic_action_candidate.name,
        baseline.decision.chosen.name
    );

    equal(
        point.diagnostic_action_candidate.minimum_sampled_score,
        baseline.decision.chosen.score
    );

    safety(point);

    console.log("Existing AI equivalence: PASS");

    console.log("\n=== REAL AI HP RANGE EVALUATION ===");

    const range = [
        Math.max(Math.min(hp,0.01),hp-2),
        Math.min(100,hp+2)
    ];

    const raw = JSON.stringify(fixture(range));

    const start = performance.now();

    const first = await evaluateOfflineObservation(
        raw,context
    );

    const elapsed = performance.now() - start;

    check(
        first.classification === "sampled_action_candidate" ||
        first.classification === "hp_sensitive",
        JSON.stringify(first.reasons)
    );

    check(first.evaluated_scenario_count >= 1);
    check(first.evaluated_scenario_count <= 3);

    for (const scenario of first.scenarios) {
        check(legalActions.includes(scenario.action));
        check(Number.isFinite(scenario.score));
    }

    safety(first);

    console.table(first.scenarios.map(scenario => ({
        hp: scenario.effective_hp_percent,
        action: scenario.action,
        name: scenario.name,
        score: scenario.score
    })));

    console.log("Classification:",first.classification);
    console.log("Real AI elapsed ms:",elapsed.toFixed(3));

    console.log("\n=== REAL AI DETERMINISM ===");

    const second = await evaluateOfflineObservation(
        raw,context
    );

    equal(second,first);

    console.log("Determinism: PASS");

    console.log("\n=== CONTEXT MISMATCH PROTECTION ===");

    const negatives = [
        value => {
            value.capture.sequence++;
        },
        value => {
            value.own.current_hp =
                value.own.current_hp === 1 ? 2 : 1;
        },
        value => {
            value.enemy.species =
                value.enemy.species === "Garchomp"
                    ? "Tyranitar"
                    : "Garchomp";
        },
        value => {
            value.enemy.current_hp_range =
                hp > 50 ? [1,10] : [90,100];
        }
    ];

    for (const mutate of negatives) {
        const invalid = fixture(range);
        mutate(invalid);

        const result = await evaluateOfflineObservation(
            JSON.stringify(invalid),
            context
        );

        equal(result.classification,"held");
        equal(result.diagnostic_action_candidate,null);
        equal(result.evaluated_scenario_count,0);
        safety(result);
    }

    console.log("Context mismatch protection: PASS");

    console.log("\n=== MISSING HP PROTECTION ===");

    const missing = await evaluateOfflineObservation(
        JSON.stringify(fixture(null)),
        context
    );

    equal(missing.classification,"held");
    equal(missing.evaluation_attempt_count,0);
    equal(missing.diagnostic_action_candidate,null);
    safety(missing);

    console.log("Missing HP: PASS");

    console.log("\n=== OFFLINE MODE PROTECTION ===");

    const invalidContext = {
        ...context,
        mode: "live_execution"
    };

    const rejected = await evaluateOfflineObservation(
        raw,invalidContext
    );

    equal(rejected.classification,"held");
    equal(rejected.evaluated_scenario_count,0);
    safety(rejected);

    console.log("Live execution rejected: PASS");

    console.log("\n=== INPUT INTEGRITY ===");

    equal(context,contextBefore);

    check(
        fs.readFileSync(sessionPath).equals(sessionBytes)
    );

    check(
        fs.readFileSync(teamPath).equals(teamBytes)
    );

    console.log("Session and team integrity: PASS");
    console.log("Assertions:",checks);
    console.log("Real AI evaluation: PASS");
    console.log("Posterior use: 0 per existing evaluator assertion");
    console.log("Live context verified: FALSE");
    console.log("Execution authorized: FALSE");
    console.log("BI009-5-C-3 TEST: PASS");
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
