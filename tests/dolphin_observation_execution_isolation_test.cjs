"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const path = require("node:path");
const cp = require("node:child_process");
const net = require("node:net");
const http = require("node:http");
const https = require("node:https");
const dgram = require("node:dgram");

const {
    syncBuiltinESMExports
} = require("node:module");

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

let checks = 0;
let monitoredCalls = 0;

const attempts = [];
const restorations = [];

function equal(actual,expected) {
    assert.deepEqual(actual,expected);
    checks++;
}

function check(value,message) {
    assert.ok(value,message);
    checks++;
}

function block(target,key,category) {
    const original = target[key];

    if (typeof original !== "function") {
        return;
    }

    const descriptor =
        Object.getOwnPropertyDescriptor(target,key);

    restorations.push(() => {
        if (descriptor) {
            Object.defineProperty(
                target,key,descriptor
            );
        } else {
            delete target[key];
        }
    });

    target[key] = function blockedOperation() {
        attempts.push({
            category,
            operation:key
        });

        throw new Error(
            `Forbidden operation: ${category}.${key}`
        );
    };

    monitoredCalls++;
}

function guardOpen(target,key) {
    const original = target[key];

    if (typeof original !== "function") {
        return;
    }

    const descriptor =
        Object.getOwnPropertyDescriptor(target,key);

    restorations.push(() => {
        Object.defineProperty(
            target,key,descriptor
        );
    });

    target[key] = function guardedOpen(
        filename,flags,...args
    ) {
        const readOnly =
            flags === undefined ||
            typeof flags === "function" ||
            flags === "r" ||
            flags === "rs" ||
            flags === "sr" ||
            flags === fs.constants.O_RDONLY;

        if (!readOnly) {
            attempts.push({
                category:"filesystem",
                operation:key
            });

            throw new Error(
                "Writable file open rejected"
            );
        }

        return Reflect.apply(
            original,
            this,
            [filename,flags,...args]
        );
    };

    monitoredCalls++;
}

function installGuards() {
    for (const key of [
        "spawn","spawnSync",
        "exec","execSync",
        "execFile","execFileSync",
        "fork"
    ]) {
        block(cp,key,"child_process");
    }

    const writeOperations = [
        "writeFile","appendFile",
        "write","writev",
        "truncate","ftruncate",
        "rename","unlink",
        "rm","rmdir",
        "mkdir","mkdtemp",
        "copyFile","cp",
        "link","symlink",
        "chmod","fchmod","lchmod",
        "chown","fchown","lchown",
        "utimes","futimes","lutimes"
    ];

    for (const key of writeOperations) {
        block(fs,key,"filesystem");
        block(fs,key+"Sync","filesystem");
        block(fsp,key,"filesystem_promises");
    }

    block(fs,"createWriteStream","filesystem");

    guardOpen(fs,"open");
    guardOpen(fs,"openSync");
    guardOpen(fsp,"open");

    block(net,"connect","network");
    block(net,"createConnection","network");

    block(
        net.Socket.prototype,
        "connect",
        "network"
    );

    block(
        net.Server.prototype,
        "listen",
        "network"
    );

    block(http,"request","network");
    block(http,"get","network");
    block(https,"request","network");
    block(https,"get","network");
    block(dgram,"createSocket","network");

    if (typeof globalThis.fetch === "function") {
        block(globalThis,"fetch","network");
    }

    syncBuiltinESMExports();
}

function restoreGuards() {
    for (const restore of restorations.reverse()) {
        restore();
    }

    syncBuiltinESMExports();
}

function verifyInstrumentation() {
    const before = attempts.length;

    assert.throws(
        () => cp.spawn("instrumentation-test")
    );

    assert.throws(
        () => fs.writeFileSync(
            "instrumentation-test",
            "blocked"
        )
    );

    assert.throws(
        () => fs.openSync(
            "instrumentation-test",
            "w"
        )
    );

    assert.throws(
        () => net.connect(1,"127.0.0.1")
    );

    equal(attempts.length-before,4);

    attempts.length = 0;
}

async function run() {
    const originalContext = structuredClone({
        session,
        team
    });

    let candidateCount = 0;
    let heldCount = 0;

    try {
        installGuards();

        console.log(
            "\n=== INSTRUMENTATION SELF TEST ==="
        );

        verifyInstrumentation();

        console.log(
            "Process, file and network guards: PASS"
        );

        console.log(
            "Monitored API entries:",
            monitoredCalls
        );

        // Load the diagnostic path only after
        // installing the side-effect guards.
        const {
            SAFETY_FLAGS
        } = require(
            "../dolphin_adapter/observation_input.cjs"
        );

        const {
            resolveGuardedStrategy
        } = require(
            "../dolphin_adapter/observation_strategy_gateway.cjs"
        );

        const capture = {
            battle_id:"execution-isolation-battle",
            stream_id:"execution-isolation-stream",
            sequence:1,
            image_sha256:"a".repeat(64)
        };

        const context = {
            mode:"offline_diagnostic_fixture",
            session,
            team,
            capture
        };

        const contextBefore =
            structuredClone(context);

        function fixture(range = [hp,hp]) {
            return {
                schema_version:1,
                mode:"diagnostic_observation",

                capture:{
                    ...capture,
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
                    SAFETY_FLAGS.map(
                        flag => [flag,false]
                    )
                )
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
                equal(
                    Object.hasOwn(result,field),
                    false
                );
            }

            if (result.classification ===
                "diagnostic_candidate_available") {

                candidateCount++;

                equal(
                    result.next_requirement,
                    "review_diagnostic_candidate"
                );

                equal(
                    result.result_guard_passed,
                    true
                );

                check(
                    result.diagnostic_action_candidate
                );

            } else {

                heldCount++;

                equal(
                    result.classification,
                    "held"
                );

                equal(
                    result.diagnostic_action_candidate,
                    null
                );
            }
        }

        async function evaluate(
            value,
            ctx = context
        ) {
            const raw = JSON.stringify(value);

            const result =
                await resolveGuardedStrategy(
                    raw,ctx
                );

            safety(result);

            equal(
                JSON.stringify(value),
                raw
            );

            equal(attempts.length,0);

            return result;
        }

        console.log(
            "\n=== REAL AI EXECUTION ISOLATION ==="
        );

        const point = fixture();

        const start = performance.now();

        const first = await evaluate(point);

        equal(
            first.classification,
            "diagnostic_candidate_available"
        );

        console.log(
            "Real AI gateway ms:",
            (performance.now()-start).toFixed(3)
        );

        for (let i = 0; i < 10; i++) {
            equal(
                await evaluate(point),
                first
            );
        }

        console.log(
            "Real AI deterministic repetitions: PASS"
        );

        const range = [
            Math.max(Math.min(hp,0.01),hp-2),
            Math.min(100,hp+2)
        ];

        const rangeResult =
            await evaluate(fixture(range));

        equal(
            rangeResult.result_guard_passed,
            true
        );

        check([
            "review_diagnostic_candidate",
            "request_more_precise_hp_observation"
        ].includes(
            rangeResult.next_requirement
        ));

        console.log(
            "Real HP range evaluation: PASS"
        );

        console.log(
            "\n=== AUTHORIZATION ISOLATION ==="
        );

        for (const flag of SAFETY_FLAGS) {
            const invalid = fixture();
            invalid[flag] = true;

            const result = await evaluate(invalid);

            equal(
                result.next_requirement,
                "safe_stop"
            );

            equal(
                result.result_guard_passed,
                false
            );
        }

        for (const mode of [
            "live_execution",
            "automatic_execution",
            "controller_operation",
            "formal_inference"
        ]) {
            const result = await evaluate(
                fixture(),
                {...context,mode}
            );

            equal(
                result.next_requirement,
                "review_offline_context"
            );

            equal(
                result.result_guard_passed,
                false
            );
        }

        console.log(
            "Authorization isolation: PASS"
        );

        console.log(
            "\n=== HELD OBSERVATION ISOLATION ==="
        );

        const missing =
            await evaluate(fixture(null));

        equal(
            missing.next_requirement,
            "request_fresh_observation"
        );

        const uncertain =
            await evaluate(fixture([0,15]));

        equal(
            uncertain.next_requirement,
            "request_fresh_observation"
        );

        const message = fixture(null);

        message.screen = "unknown";
        message.own.current_hp = null;
        message.own.max_hp = null;

        message.message = {
            actor_candidate:"enemy",
            move_candidate:"Crunch",
            message_candidate:true
        };

        const waiting =
            await evaluate(message);

        equal(
            waiting.next_requirement,
            "wait_for_stable_screen"
        );

        const stale = fixture(null);

        stale.capture.sequence = 2;
        stale.capture.continuity_confirmed = true;
        stale.enemy.reference_is_stale = true;

        stale.enemy.last_available_reference = {
            battle_id:capture.battle_id,
            stream_id:capture.stream_id,
            species:stale.enemy.species,
            subject_id:stale.enemy.subject_id,
            appearance_id:stale.enemy.appearance_id,
            sequence:1,
            diagnostic_percent_range:[hp,hp]
        };

        const staleResult =
            await evaluate(stale);

        equal(
            staleResult.next_requirement,
            "request_fresh_observation"
        );

        const foreign = fixture();

        foreign.capture.sequence = 999;

        const foreignResult =
            await evaluate(foreign);

        equal(
            foreignResult.next_requirement,
            "safe_stop"
        );

        console.log(
            "Missing, stale and mismatched input: PASS"
        );

        console.log(
            "\n=== MALFORMED TRANSPORT ISOLATION ==="
        );

        for (const raw of [
            "",
            "{}",
            "null",
            "[]",
            "{invalid}",
            Buffer.from([0xff])
        ]) {
            const result =
                await resolveGuardedStrategy(
                    raw,context
                );

            safety(result);

            equal(
                result.next_requirement,
                "safe_stop"
            );

            equal(attempts.length,0);
        }

        console.log(
            "Malformed transport: PASS"
        );

        console.log(
            "\n=== HELD INPUT STRESS TEST ==="
        );

        const raw = JSON.stringify(fixture(null));

        const timer = performance.now();

        for (let i = 0; i < 10000; i++) {
            equal(
                await resolveGuardedStrategy(
                    raw,context
                ),
                missing
            );
        }

        console.log(
            "Held mean ms:",
            (performance.now()-timer)/10000
        );

        equal(attempts.length,0);

        equal(context,contextBefore);

        equal(
            {session,team},
            originalContext
        );

        console.log(
            "10000 held repetitions: PASS"
        );

    } finally {

        restoreGuards();
    }

    console.log(
        "\n=== POST EXECUTION INTEGRITY ==="
    );

    check(
        fs.readFileSync(sessionPath)
            .equals(sessionBytes)
    );

    check(
        fs.readFileSync(teamPath)
            .equals(teamBytes)
    );

    equal(attempts.length,0);

    console.log("Assertions:",checks);
    console.log("Diagnostic candidates:",candidateCount);
    console.log("Held results:",heldCount);

    console.log(
        "Forbidden API attempts:",
        attempts.length
    );

    console.log("Child process attempts: 0");
    console.log("Monitored file write attempts: 0");
    console.log("Monitored network attempts: 0");
    console.log("Session and team integrity: PASS");
    console.log("Instrumentation restored: PASS");
    console.log("Execution authorized: FALSE");
    console.log("BI009-6-C TEST: PASS");
}

run().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
