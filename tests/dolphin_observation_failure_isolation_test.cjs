"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const {
    SAFETY_FLAGS
} = require(
    "../dolphin_adapter/observation_input.cjs"
);

const fallbackPath = require.resolve(
    "../dolphin_adapter/observation_strategy_fallback.cjs"
);

const gatewayPath = require.resolve(
    "../dolphin_adapter/observation_strategy_gateway.cjs"
);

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

function equal(actual,expected) {
    assert.deepEqual(actual,expected);
    checks++;
}

function fixture(sequence = 1,range = [hp,hp]) {
    return {
        schema_version:1,
        mode:"diagnostic_observation",

        capture:{
            battle_id:"failure-isolation-battle",
            stream_id:"failure-isolation-stream",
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
            current_hp_range:range,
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

    for (const field of [
        "evaluation",
        "scenarios",
        "controller_command",
        "posterior",
        "evidence",
        "session",
        "team"
    ]) {
        equal(Object.hasOwn(result,field),false);
    }
}

function held(result,requirement = "safe_stop") {
    safety(result);

    equal(result.classification,"held");
    equal(result.next_requirement,requirement);
    equal(result.diagnostic_action_candidate,null);
    equal(result.result_guard_passed,false);
}

function candidate(result) {
    safety(result);

    equal(
        result.classification,
        "diagnostic_candidate_available"
    );

    equal(
        result.next_requirement,
        "review_diagnostic_candidate"
    );

    equal(result.result_guard_passed,true);

    equal(
        typeof result.diagnostic_action_candidate.action,
        "string"
    );
}

async function withMock(mock,callback) {
    const fallbackEntry = require.cache[fallbackPath];
    const gatewayEntry = require.cache[gatewayPath];

    try {
        fallbackEntry.exports = {
            ...originalFallback,
            resolveStrategyFallback:
                async (...args) => mock(...args)
        };

        delete require.cache[gatewayPath];

        const gateway = require(gatewayPath);

        return await callback(
            gateway.resolveGuardedStrategy
        );

    } finally {
        fallbackEntry.exports = originalFallback;
        require.cache[fallbackPath] = fallbackEntry;
        require.cache[gatewayPath] = gatewayEntry;
    }
}

async function run() {
    const value = fixture();
    const raw = JSON.stringify(value);
    const context = makeContext(value);

    const contextBefore = structuredClone(context);

    const resolve =
        originalGateway.resolveGuardedStrategy;

    console.log("\n=== REAL AI BASELINE ===");

    const baseline = await resolve(raw,context);

    candidate(baseline);

    const normalFallback =
        await originalFallback.resolveStrategyFallback(
            raw,context
        );

    console.log("Real AI baseline: PASS");

    console.log("\n=== EXCEPTION AND RECOVERY ===");

    let calls = 0;

    await withMock(
        async () => {
            calls++;

            if (calls%2 === 1) {
                throw new Error(
                    "Injected evaluation failure"
                );
            }

            return structuredClone(normalFallback);
        },

        async guarded => {
            for (let i = 0; i < 100; i++) {
                const failed =
                    await guarded(raw,context);

                held(failed);

                equal(
                    failed.reasons.includes(
                        "guarded_strategy_rejected"
                    ),
                    true
                );

                equal(
                    await guarded(raw,context),
                    baseline
                );
            }
        }
    );

    equal(calls,200);

    console.log("Exception/recovery cycles: 100/100 PASS");

    console.log("\n=== MALFORMED RESULT RECOVERY ===");

    const invalidResults = [
        null,
        undefined,
        {},
        [],
        "invalid",
        123,
        {
            ...normalFallback,
            execution_authorized:true
        },
        {
            ...normalFallback,
            formal_evidence:{invalid:true}
        },
        {
            ...normalFallback,
            evaluation_reasons:null
        },
        {
            ...normalFallback,
            next_requirement:"execute_action"
        }
    ];

    for (const invalid of invalidResults) {
        await withMock(
            async () => invalid,

            async guarded => {
                held(await guarded(raw,context));
            }
        );

        equal(
            await resolve(raw,context),
            baseline
        );
    }

    console.log(
        "Malformed result recovery: "+
        invalidResults.length+"/"+
        invalidResults.length+" PASS"
    );

    console.log("\n=== INVALID CONTEXT ISOLATION ===");

    for (const mode of [
        "live_execution",
        "formal_inference"
    ]) {
        const invalid = {
            ...context,
            mode
        };

        held(
            await resolve(raw,invalid),
            "review_offline_context"
        );

        const fallback =
            await originalFallback.resolveStrategyFallback(
                raw,invalid
            );

        equal(fallback.evaluation,null);
    }

    for (const [field,wrong] of [
        ["sequence",999],
        ["battle_id","foreign-battle"],
        ["stream_id","foreign-stream"],
        ["image_sha256","b".repeat(64)]
    ]) {
        const invalid = structuredClone(context);

        invalid.capture[field] = wrong;

        const fallback =
            await originalFallback.resolveStrategyFallback(
                raw,invalid
            );

        equal(fallback.evaluation,null);

        equal(
            fallback.evaluation_reasons.includes(
                "offline_capture_context_mismatch"
            ),
            true
        );

        const result = await resolve(raw,invalid);

        held(result);

        equal(
            result.reasons.includes(
                "offline_capture_context_mismatch"
            ),
            true
        );

        equal(
            await resolve(raw,context),
            baseline
        );
    }

    console.log("Invalid contexts: 6/6 PASS");

    console.log("\n=== CONCURRENT REQUEST ISOLATION ===");

    const jobs = [];
    const resultsBySequence = new Map();
    const completionOrder = [];

    for (let i = 0; i < 64; i++) {
        const sequence = 100+i;
        const available = i%2 === 0;

        const item = fixture(
            sequence,
            available ? [hp,hp] : null
        );

        const itemRaw = JSON.stringify(item);
        const itemContext = makeContext(item);

        const fallback =
            await originalFallback.resolveStrategyFallback(
                itemRaw,itemContext
            );

        resultsBySequence.set(sequence,fallback);

        jobs.push({
            sequence,
            available,
            raw:itemRaw,
            context:itemContext
        });
    }

    await withMock(
        async input => {
            const item = JSON.parse(
                Buffer.isBuffer(input)
                    ? input.toString("utf8")
                    : input
            );

            const sequence = item.capture.sequence;

            await new Promise(done =>
                setTimeout(
                    done,
                    (163-sequence)%8
                )
            );

            completionOrder.push(sequence);

            return structuredClone(
                resultsBySequence.get(sequence)
            );
        },

        async guarded => {
            const results = await Promise.all(
                jobs.map(job =>
                    guarded(job.raw,job.context)
                )
            );

            for (let i = 0; i < jobs.length; i++) {
                const job = jobs[i];
                const result = results[i];

                equal(
                    result.capture.sequence,
                    job.sequence
                );

                if (job.available) {
                    candidate(result);
                } else {
                    held(
                        result,
                        "request_fresh_observation"
                    );
                }
            }
        }
    );

    equal(completionOrder.length,64);
    equal(new Set(completionOrder).size,64);

    console.log("Concurrent requests: 64/64 PASS");

    console.log("\n=== ASYNC INPUT COPY ISOLATION ===");

    const callerBuffer = Buffer.from(raw,"utf8");
    const callerContext = structuredClone(context);

    let release;
    let received;
    let entered;

    const barrier = new Promise(done => {
        release = done;
    });

    const entrySignal = new Promise(done => {
        entered = done;
    });

    await withMock(
        async (input,ctx) => {
            received = {input,ctx};
            entered();

            await barrier;

            equal(
                Buffer.isBuffer(received.input)
                    ? received.input.toString("utf8")
                    : received.input,
                raw
            );

            equal(received.ctx,contextBefore);

            return structuredClone(normalFallback);
        },

        async guarded => {
            const pending = guarded(
                callerBuffer,
                callerContext
            );

            await entrySignal;

            callerBuffer.fill(0);
            callerContext.capture.sequence = 99999;
            callerContext.session.enemy.hp_percent = 1;

            release();

            equal(await pending,baseline);
        }
    );

    console.log("Caller mutation isolation: PASS");

    console.log("\n=== MIXED FAILURE STRESS ===");

    const malformed = [
        "",
        "{}",
        "null",
        "[]",
        "{invalid}",
        '{"schema_version":1,"schema_version":1}',
        Buffer.from([0xff,0xfe]),
        " ".repeat(65537)
    ];

    const missingValue = fixture(2,null);
    const missingRaw = JSON.stringify(missingValue);
    const missingContext = makeContext(missingValue);

    const missingBaseline =
        await resolve(missingRaw,missingContext);

    held(
        missingBaseline,
        "request_fresh_observation"
    );

    const timer = performance.now();

    for (let i = 0; i < 10000; i++) {
        const invalid =
            malformed[i%malformed.length];

        held(await resolve(invalid,context));

        equal(
            await resolve(
                missingRaw,
                missingContext
            ),
            missingBaseline
        );
    }

    console.log("Malformed requests: 10000 PASS");
    console.log("Held recovery requests: 10000 PASS");

    console.log(
        "Mean request ms:",
        ((performance.now()-timer)/20000).toFixed(6)
    );

    console.log("\n=== FINAL REAL AI RECOVERY ===");

    equal(
        await resolve(raw,context),
        baseline
    );

    equal(context,contextBefore);

    equal(
        require(fallbackPath),
        originalFallback
    );

    equal(
        require(gatewayPath),
        originalGateway
    );

    equal(
        fs.readFileSync(sessionPath).equals(sessionBytes),
        true
    );

    equal(
        fs.readFileSync(teamPath).equals(teamBytes),
        true
    );

    console.log("\n=== FAILURE ISOLATION SUMMARY ===");
    console.log("Assertions:",checks);
    console.log("Exception recovery: PASS");
    console.log("Malformed result recovery: PASS");
    console.log("Invalid context isolation: PASS");
    console.log("Concurrent request isolation: PASS");
    console.log("Async input copy isolation: PASS");
    console.log("Mixed stress requests: 20000 PASS");
    console.log("Final real AI recovery: PASS");
    console.log("Module restoration: PASS");
    console.log("Session and team integrity: PASS");
    console.log("Formal inference authorized: FALSE");
    console.log("Posterior update authorized: FALSE");
    console.log("Execution authorized: FALSE");
    console.log("BI009-6-D-FINAL TEST: PASS");
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
