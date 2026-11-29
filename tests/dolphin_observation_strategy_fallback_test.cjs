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
    resolveStrategyFallback
} = require(
    "../dolphin_adapter/observation_strategy_fallback.cjs"
);

let checks = 0;

function equal(actual, expected) {
    assert.deepEqual(actual, expected);
    checks++;
}

function check(value, message) {
    assert.ok(value,message);
    checks++;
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

const capture = {
    battle_id: "offline-fallback-battle",
    stream_id: "offline-fallback-stream",
    sequence: 20,
    image_sha256: "b".repeat(64)
};

const context = {
    mode: "offline_diagnostic_fixture",
    session,
    team,
    capture
};

function fixture() {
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
            current_hp_range: [hp,hp],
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

function clearHP(value) {
    value.own.current_hp = null;
    value.own.max_hp = null;
    value.enemy.current_hp_range = null;
}

async function held(value, requirement, ctx = context) {
    const result = await resolveStrategyFallback(
        JSON.stringify(value),
        ctx
    );

    equal(result.classification,"held");
    equal(result.next_requirement,requirement);
    equal(result.diagnostic_action_candidate,null);
    safety(result);

    return result;
}

async function run() {
    const originalContext = structuredClone(context);

    console.log("\n=== INVALID INPUT PROTECTION ===");

    for (const raw of [
        "",
        "{}",
        "null",
        "[]",
        "{invalid}",
        Buffer.from([0xff])
    ]) {
        const result = await resolveStrategyFallback(
            raw,context
        );

        equal(result.next_requirement,"safe_stop");
        equal(result.evaluation,null);
        equal(result.diagnostic_action_candidate,null);
        safety(result);
    }

    for (const flag of SAFETY_FLAGS) {
        const value = fixture();
        value[flag] = true;

        await held(value,"safe_stop");
    }

    console.log("Invalid and authorized input: PASS");

    console.log("\n=== MISSING HP FALLBACK ===");

    {
        const value = fixture();
        value.enemy.current_hp_range = null;

        const result = await held(
            value,"request_fresh_observation"
        );

        equal(result.evaluation,null);
    }

    {
        const value = fixture();
        value.enemy.current_hp_range = [0,15];

        await held(
            value,"request_fresh_observation"
        );
    }

    {
        const value = fixture();
        value.own.current_hp = null;
        value.own.max_hp = null;

        await held(
            value,"request_fresh_observation"
        );
    }

    console.log("Missing or uncertain HP: PASS");

    console.log("\n=== STALE HP FALLBACK ===");

    {
        const value = fixture();

        value.capture.continuity_confirmed = true;
        value.enemy.current_hp_range = null;
        value.enemy.reference_is_stale = true;

        value.enemy.last_available_reference = {
            battle_id: capture.battle_id,
            stream_id: capture.stream_id,
            species: value.enemy.species,
            subject_id: value.enemy.subject_id,
            appearance_id: value.enemy.appearance_id,
            sequence: 19,
            diagnostic_percent_range: [98,100]
        };

        const result = await held(
            value,"request_fresh_observation"
        );

        equal(result.evaluation,null);

        check(
            result.observation_reasons.includes(
                "stale_enemy_hp_reference"
            )
        );
    }

    console.log("Stale HP isolation: PASS");

    console.log("\n=== IDENTITY FALLBACK ===");

    {
        const value = fixture();

        value.enemy.current_hp_range = null;
        value.enemy.species = null;
        value.enemy.subject_id = null;
        value.enemy.appearance_id = null;

        await held(value,"revalidate_identity");
    }

    console.log("Missing identity: PASS");

    console.log("\n=== SCREEN FALLBACK ===");

    {
        const value = fixture();

        value.screen = "unknown";
        clearHP(value);

        await held(value,"review_screen_state");
    }

    {
        const value = fixture();

        value.screen = "unknown";
        clearHP(value);

        value.message = {
            actor_candidate: "own",
            move_candidate: "Earthquake",
            message_candidate: true
        };

        await held(value,"wait_for_stable_screen");
    }

    {
        const value = fixture();

        value.screen = "unknown";
        clearHP(value);

        value.message.move_candidate = "Crunch";

        await held(value,"wait_for_stable_screen");
    }

    {
        const value = fixture();

        value.screen = "battle_switch";
        clearHP(value);

        await held(
            value,"review_replacement_state"
        );
    }

    {
        const value = fixture();
        value.own.current_hp = 0;

        await held(
            value,"review_replacement_state"
        );
    }

    console.log("Screen and replacement handling: PASS");

    console.log("\n=== OFFLINE CONTEXT FALLBACK ===");

    await held(
        fixture(),
        "review_offline_context",
        null
    );

    await held(
        fixture(),
        "review_offline_context",
        {...context,mode:"live_execution"}
    );

    {
        const value = fixture();
        value.capture.sequence++;

        const result = await held(
            value,"safe_stop"
        );

        equal(result.evaluation,null);

        check(
            result.evaluation_reasons.includes(
                "offline_capture_context_mismatch"
            )
        );
    }

    console.log("Invalid context isolation: PASS");

    console.log("\n=== REAL AI CANDIDATE ===");

    const raw = JSON.stringify(fixture());

    const start = performance.now();

    const candidate = await resolveStrategyFallback(
        raw,context
    );

    const elapsed = performance.now() - start;

    equal(
        candidate.classification,
        "diagnostic_candidate_available"
    );

    equal(
        candidate.next_requirement,
        "review_diagnostic_candidate"
    );

    check(candidate.diagnostic_action_candidate);

    equal(
        candidate.evaluation.evaluated_scenario_count,
        1
    );

    safety(candidate);

    console.log(
        "Diagnostic action:",
        candidate.diagnostic_action_candidate
    );

    console.log(
        "Real AI evaluation ms:",
        elapsed.toFixed(3)
    );

    console.log("Real AI candidate: PASS");

    console.log("\n=== HP RANGE FALLBACK ===");

    {
        const value = fixture();

        value.enemy.current_hp_range = [
            Math.max(Math.min(hp,0.01),hp-2),
            Math.min(100,hp+2)
        ];

        const result = await resolveStrategyFallback(
            JSON.stringify(value),
            context
        );

        safety(result);

        if (
            result.evaluation.classification ===
                "hp_sensitive"
        ) {
            equal(
                result.next_requirement,
                "request_more_precise_hp_observation"
            );

            equal(
                result.diagnostic_action_candidate,
                null
            );
        } else {
            equal(
                result.classification,
                "diagnostic_candidate_available"
            );

            equal(
                result.next_requirement,
                "review_diagnostic_candidate"
            );
        }

        console.log(
            "Range classification:",
            result.evaluation.classification
        );

        console.log(
            "Next requirement:",
            result.next_requirement
        );
    }

    console.log("\n=== DETERMINISM AND COPY ISOLATION ===");

    const missing = fixture();
    missing.enemy.current_hp_range = null;

    const missingRaw = JSON.stringify(missing);

    const expected = await resolveStrategyFallback(
        missingRaw,context
    );

    const timer = performance.now();

    for (let i = 0; i < 10000; i++) {
        equal(
            await resolveStrategyFallback(
                missingRaw,context
            ),
            expected
        );
    }

    console.log(
        "Fallback mean ms:",
        (performance.now()-timer)/10000
    );

    const changed = await resolveStrategyFallback(
        missingRaw,context
    );

    changed.capture.sequence = 999;
    changed.observation_reasons.push("changed");

    equal(
        await resolveStrategyFallback(
            missingRaw,context
        ),
        expected
    );

    equal(context,originalContext);

    check(
        fs.readFileSync(sessionPath).equals(sessionBytes)
    );

    check(
        fs.readFileSync(teamPath).equals(teamBytes)
    );

    console.log("10000 deterministic repetitions: PASS");
    console.log("Copy isolation: PASS");
    console.log("Session and team integrity: PASS");

    console.log("\n=== FALLBACK TEST SUMMARY ===");
    console.log("Assertions:",checks);
    console.log("Real strategy AI: CONNECTED_OFFLINE");
    console.log("Automatic retry: DISABLED");
    console.log("Automatic recapture: DISABLED");
    console.log("Formal inference: DISABLED");
    console.log("Execution authorized: FALSE");
    console.log("BI009-5-D TEST: PASS");
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
