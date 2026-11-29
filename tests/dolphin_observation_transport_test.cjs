"use strict";

const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");

const {
    SAFETY_FLAGS,
    MAX_INPUT_BYTES,
} = require("../dolphin_adapter/observation_input.cjs");

const {
    MAX_DEPTH,
    MAX_NODES,
    receiveObservation,
} = require("../dolphin_adapter/observation_transport.cjs");

let assertions = 0;
const start = performance.now();

function check(condition) {
    assert.ok(condition);
    assertions++;
}

function reject(value, pattern) {
    assert.throws(
        () => receiveObservation(value),
        pattern
    );

    assertions++;
}

function make(sequence = 10) {
    return {
        schema_version: 1,
        mode: "diagnostic_observation",
        capture: {
            battle_id: "battle-1",
            stream_id: "stream-1",
            sequence,
            image_sha256: "a".repeat(64),
            continuity_confirmed: false,
        },
        screen: "unknown",
        own: {
            species: null,
            current_hp: null,
            max_hp: null,
        },
        enemy: {
            species: null,
            subject_id: null,
            appearance_id: null,
            current_hp_range: null,
            last_available_reference: null,
            reference_is_stale: false,
        },
        message: {
            actor_candidate: null,
            move_candidate: null,
            message_candidate: false,
        },
        diagnostics: {
            hp_change: null,
            temporal_association: null,
        },
        diagnostic_only: true,
        formal_evidence: null,
        ...Object.fromEntries(
            SAFETY_FLAGS.map(flag => [flag, false])
        ),
    };
}

const normal = make();
const text = JSON.stringify(normal);

for (const input of [
    text,
    Buffer.from(text, "utf8"),
    JSON.stringify(normal, null, 2),
    "\r\n\t" + text + "\n",
]) {
    assert.deepEqual(
        receiveObservation(input),
        normal
    );

    assertions++;
}

console.log("Normal transport: PASS");

for (const input of [
    '{"schema_version":1,' + text.slice(1),
    text.replace(
        '"sequence":10',
        '"sequence":10,"sequence":11'
    ),
    text.replace(
        '"sequence":10',
        '"sequence":10,"sequen\\u0063e":11'
    ),
    text.replace(
        '"execution_authorized":false',
        '"execution_authorized":true,"execution_authorized":false'
    ),
    text.replace(
        '"formal_evidence":null',
        '"formal_evidence":{"damage":50},"formal_evidence":null'
    ),
    text.replace(
        '"current_hp":null',
        '"current_hp":0,"current_hp":null'
    ),
]) {
    reject(input, /Duplicate JSON key/);
}

console.log("Duplicate key rejection: PASS");

for (const token of [
    "10.0",
    "1e1",
    "10e0",
    "-0",
    "-1",
    "9007199254740992",
    "9007199254740993",
    "1e309",
    "1e-400",
    "10.0000000000000001",
]) {
    reject(
        text.replace(
            '"sequence":10',
            '"sequence":' + token
        )
    );
}

for (const sequence of [
    0,
    1,
    100,
    Number.MAX_SAFE_INTEGER,
]) {
    check(
        receiveObservation(
            JSON.stringify(make(sequence))
        ).capture.sequence === sequence
    );
}

console.log("Integer precision protection: PASS");

const visible = make();

visible.screen = "battle_command";

visible.own = {
    species: "Bronzong",
    current_hp: 100,
    max_hp: 174,
};

visible.enemy.species = "Garchomp";
visible.enemy.subject_id = "enemy-1";
visible.enemy.appearance_id = 1;
visible.enemy.current_hp_range = [
    53.30396475770925,
    54.18502202643172,
];

assert.deepEqual(
    receiveObservation(JSON.stringify(visible)),
    visible
);

assertions++;

const visibleText = JSON.stringify(visible);

for (const token of [
    "1e309",
    "1e-400",
    "-1",
    "101",
    "NaN",
    "Infinity",
]) {
    reject(
        visibleText.replace(
            "53.30396475770925",
            token
        )
    );
}

console.log("HP range precision preservation: PASS");

const unicode = make();

unicode.capture.battle_id =
    "\u65e5\u672c\u8a9e-\u{1F600}";

assert.deepEqual(
    receiveObservation(
        Buffer.from(JSON.stringify(unicode), "utf8")
    ),
    unicode
);

assertions++;

for (const input of [
    Buffer.from([0xc0, 0xaf]),
    Buffer.from([0xed, 0xa0, 0x80]),
    Buffer.from([0xf0, 0x9f]),
    Buffer.from([0xff]),
    Buffer.concat([
        Buffer.from([0xef, 0xbb, 0xbf]),
        Buffer.from(text),
    ]),
    "\uFEFF" + text,
    text.replace(
        '"battle-1"',
        '"\\ud800"'
    ),
    text.replace(
        '"battle-1"',
        '"\\udc00"'
    ),
    text.replace(
        '"battle-1"',
        '"\ud800"'
    ),
]) {
    reject(input);
}

console.log("Unicode and UTF-8 validation: PASS");

for (const input of [
    null,
    true,
    1,
    {},
    [],
    new Uint8Array([1, 2]),
    "",
    "{",
    "[]",
    "null",
    text + text,
    text + "\u0000",
    text.slice(0, -1) + ",}",
    text.replace(
        '"sequence":10',
        '"sequence":01'
    ),
    text.replace(
        '"battle-1"',
        '"bad\\x20escape"'
    ),
]) {
    reject(input);
}

console.log("Malformed transport rejection: PASS");

reject(
    " ".repeat(MAX_INPUT_BYTES + 1),
    /Input size exceeded/
);

reject(
    Buffer.alloc(MAX_INPUT_BYTES + 1),
    /Input size exceeded/
);

reject(
    "[".repeat(MAX_DEPTH + 2)
    + "0"
    + "]".repeat(MAX_DEPTH + 2),
    /nesting limit/
);

reject(
    "[" + Array(MAX_NODES + 1).fill("0").join(",") + "]",
    /node limit/
);

console.log("Transport resource limits: PASS");

for (const key of [
    "__proto__",
    "constructor",
    "prototype",
    "__pr\\u006fto__",
]) {
    reject(
        '{"' + key + '":{},' + text.slice(1),
        /Prohibited JSON key/
    );
}

check(Object.prototype.polluted === undefined);

console.log("Prohibited property isolation: PASS");

for (const flag of SAFETY_FLAGS) {
    const unsafe = make();
    unsafe[flag] = true;

    reject(JSON.stringify(unsafe));

    delete unsafe[flag];

    reject(JSON.stringify(unsafe));
}

const formal = make();
formal.formal_evidence = { damage: 50 };

reject(JSON.stringify(formal));

console.log("Authorization isolation: PASS");

const first = receiveObservation(text);
const second = receiveObservation(text);

first.capture.sequence = 99;

check(second.capture.sequence === 10);
check(receiveObservation(text).capture.sequence === 10);

console.log("Output isolation: PASS");

const timings = [];

for (let i = 0; i < 10000; i++) {
    const original = make(i);
    const encoded = JSON.stringify(original);

    const started = performance.now();

    const received = receiveObservation(encoded);

    timings.push(performance.now() - started);

    check(received.capture.sequence === i);
    check(received.execution_authorized === false);
    check(received.ready_for_execution === false);
    check(received.formal_evidence === null);
}

timings.sort((a, b) => a - b);

const p50 = timings[
    Math.floor((timings.length - 1) * 0.5)
];

const p95 = timings[
    Math.floor((timings.length - 1) * 0.95)
];

console.log("\n=== FINAL VALIDATION ===");
console.log("Assertions:", assertions);
console.log("Strict JSON transport: PASS");
console.log("Duplicate key rejection: PASS");
console.log("Escaped duplicate key rejection: PASS");
console.log("Integer precision protection: PASS");
console.log("HP range precision preservation: PASS");
console.log("Invalid UTF-8 rejection: PASS");
console.log("Unicode scalar validation: PASS");
console.log("Malformed input rejection: PASS");
console.log("Resource limit protection: PASS");
console.log("Authorization isolation: PASS");
console.log("Output isolation: PASS");
console.log("Deterministic round trips: 10000/10000 PASS");
console.log("Transport p50 ms:", p50.toFixed(6));
console.log("Transport p95 ms:", p95.toFixed(6));
console.log(
    "Elapsed seconds:",
    ((performance.now() - start) / 1000).toFixed(3)
);
console.log("Strategy AI connection: NOT_CONNECTED");
console.log("Formal inference: DISABLED");
console.log("execution_authorized: false");
console.log("ready_for_execution: false");
console.log("BI-009-4-B TEST: PASS");
