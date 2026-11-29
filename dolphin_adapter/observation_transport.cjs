"use strict";

/**
 * Strict JSON transport boundary for diagnostic observations.
 *
 * No file access, database access, inference, or execution.
 */

const { TextDecoder } = require("node:util");

const {
    MAX_INPUT_BYTES,
    validateObservationEnvelope,
} = require("./observation_input.cjs");

const MAX_DEPTH = 16;
const MAX_NODES = 4096;

const INTEGER_FIELDS = new Set([
    "schema_version",
    "sequence",
    "appearance_id",
    "current_hp",
    "max_hp",
]);

function fail(message) {
    throw new TypeError(message);
}

function decodeInput(input) {
    let text;

    if (typeof input === "string") {
        if (Buffer.byteLength(input, "utf8") > MAX_INPUT_BYTES) {
            fail("Input size exceeded");
        }

        if (!input.isWellFormed()) {
            fail("Invalid Unicode string");
        }

        text = input;

    } else if (Buffer.isBuffer(input)) {
        if (input.length > MAX_INPUT_BYTES) {
            fail("Input size exceeded");
        }

        text = new TextDecoder("utf-8", {
            fatal: true,
            ignoreBOM: true,
        }).decode(input);

    } else {
        fail("JSON string or Buffer required");
    }

    if (text.charCodeAt(0) === 0xFEFF) {
        fail("Byte order mark prohibited");
    }

    return text;
}

function inspectJson(text) {
    let index = 0;
    let nodes = 0;

    function whitespace() {
        while (
            index < text.length
            && /[ \t\r\n]/.test(text[index])
        ) {
            index++;
        }
    }

    function expect(character) {
        whitespace();

        if (text[index] !== character) {
            fail("Unexpected JSON token");
        }

        index++;
    }

    function readString() {
        whitespace();

        if (text[index] !== '"') {
            fail("JSON string required");
        }

        const start = index++;

        while (index < text.length) {
            const character = text[index++];

            if (character === "\\") {
                if (index >= text.length) {
                    fail("Incomplete escape");
                }

                index++;
                continue;
            }

            if (character === '"') {
                const value = JSON.parse(
                    text.slice(start, index)
                );

                if (!value.isWellFormed()) {
                    fail("Invalid Unicode scalar");
                }

                return value;
            }

            if (character.charCodeAt(0) < 32) {
                fail("Unescaped control character");
            }
        }

        fail("Unterminated JSON string");
    }

    function readNumber(field) {
        const match = text.slice(index).match(
            /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/
        );

        if (!match) {
            fail("Invalid JSON number");
        }

        const token = match[0];
        index += token.length;

        const value = Number(token);

        if (!Number.isFinite(value)) {
            fail("Non-finite JSON number");
        }

        if (
            value === 0
            && /[1-9]/.test(
                token.split(/[eE]/)[0]
            )
        ) {
            fail("Numeric underflow");
        }

        if (
            Number.isInteger(value)
            && !Number.isSafeInteger(value)
        ) {
            fail("Unsafe integer precision");
        }

        if (INTEGER_FIELDS.has(field)) {
            if (
                !/^(?:0|[1-9][0-9]*)$/.test(token)
                || !Number.isSafeInteger(value)
            ) {
                fail("Invalid integer representation");
            }
        }
    }

    function readValue(depth, field = null) {
        whitespace();

        if (depth > MAX_DEPTH) {
            fail("JSON nesting limit exceeded");
        }

        if (++nodes > MAX_NODES) {
            fail("JSON node limit exceeded");
        }

        const character = text[index];

        if (character === "{") {
            index++;

            const keys = new Set();

            whitespace();

            if (text[index] === "}") {
                index++;
                return;
            }

            while (true) {
                const key = readString();

                if (keys.has(key)) {
                    fail("Duplicate JSON key");
                }

                if (
                    key === "__proto__"
                    || key === "constructor"
                    || key === "prototype"
                ) {
                    fail("Prohibited JSON key");
                }

                keys.add(key);

                expect(":");
                readValue(depth + 1, key);

                whitespace();

                if (text[index] === "}") {
                    index++;
                    return;
                }

                expect(",");
            }
        }

        if (character === "[") {
            index++;

            whitespace();

            if (text[index] === "]") {
                index++;
                return;
            }

            while (true) {
                readValue(depth + 1);

                whitespace();

                if (text[index] === "]") {
                    index++;
                    return;
                }

                expect(",");
            }
        }

        if (character === '"') {
            readString();
            return;
        }

        for (const literal of ["true", "false", "null"]) {
            if (text.startsWith(literal, index)) {
                index += literal.length;
                return;
            }
        }

        if (
            character !== undefined
            && /[-0-9]/.test(character)
        ) {
            readNumber(field);
            return;
        }

        fail("Invalid JSON value");
    }

    readValue(0);
    whitespace();

    if (index !== text.length) {
        fail("Trailing JSON content");
    }

    return true;
}

function receiveObservation(input) {
    const text = decodeInput(input);

    inspectJson(text);

    const observation = JSON.parse(text);

    validateObservationEnvelope(observation);

    return observation;
}

module.exports = Object.freeze({
    MAX_DEPTH,
    MAX_NODES,
    receiveObservation,
});
