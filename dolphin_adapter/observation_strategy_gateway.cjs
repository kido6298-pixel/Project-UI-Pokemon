"use strict";

const assert = require("node:assert/strict");

const {
    SAFETY_FLAGS
} = require("./observation_input.cjs");

const {
    prepareStrategyObservation
} = require("./observation_strategy_input.cjs");

const {
    resolveStrategyFallback
} = require("./observation_strategy_fallback.cjs");

const {
    validateStrategyResult
} = require("./observation_strategy_result_guard.cjs");

const EXTRA_FLAGS = Object.freeze([
    "posterior_update_authorized",
    "strategy_evaluation_authorized",
    "ready_for_ai",
    "recapture_authorized",
    "retry_authorized",
    "automatic_retry",
    "controller_operation_authorized",
    "live_context_verified",
    "context_binding_verified"
]);

const REQUIREMENTS = Object.freeze([
    "safe_stop",
    "review_replacement_state",
    "wait_for_stable_screen",
    "review_screen_state",
    "revalidate_identity",
    "request_fresh_observation",
    "review_offline_context",
    "request_more_precise_hp_observation",
    "review_diagnostic_candidate"
]);

function baseResult() {
    return {
        schema_version: 1,
        mode: "guarded_diagnostic_strategy",
        classification: "held",
        next_requirement: "safe_stop",
        capture: null,
        diagnostic_action_candidate: null,
        result_guard_passed: false,
        reasons: [],
        diagnostic_only: true,
        formal_evidence: null,

        ...Object.fromEntries(
            [...SAFETY_FLAGS,...EXTRA_FLAGS]
                .map(flag => [flag,false])
        )
    };
}

function validateFallbackResult(input, prepared, value) {
    assert(value && typeof value === "object");

    assert.equal(value.schema_version,1);

    assert.equal(
        value.mode,
        "diagnostic_strategy_fallback"
    );

    assert.equal(value.diagnostic_only,true);
    assert.equal(value.formal_evidence,null);

    for (const flag of [
        ...SAFETY_FLAGS,
        ...EXTRA_FLAGS
    ]) {
        assert.equal(value[flag],false,flag);
    }

    assert.deepEqual(
        value.capture,
        prepared.capture
    );

    assert.deepEqual(
        value.observation_reasons,
        prepared.reasons
    );

    assert(
        REQUIREMENTS.includes(
            value.next_requirement
        )
    );

    assert([
        "held",
        "diagnostic_candidate_available"
    ].includes(value.classification));

    assert(Array.isArray(value.evaluation_reasons));

    assert(value.evaluation_reasons.every(
        reason =>
            typeof reason === "string" &&
            reason.trim().length > 0
    ));

    if (value.evaluation === null) {
        assert.equal(value.classification,"held");

        assert.equal(
            value.diagnostic_action_candidate,
            null
        );

        assert.notEqual(
            value.next_requirement,
            "review_diagnostic_candidate"
        );

        assert.notEqual(
            value.next_requirement,
            "request_more_precise_hp_observation"
        );

        return true;
    }

    assert.equal(
        prepared.diagnostic_input_available,
        true
    );

    validateStrategyResult(
        input,
        value.evaluation
    );

    assert.deepEqual(
        value.evaluation_reasons,
        value.evaluation.reasons
    );

    switch (value.evaluation.classification) {

        case "held":

            assert.equal(
                value.classification,
                "held"
            );

            assert.equal(
                value.next_requirement,
                "safe_stop"
            );

            assert.equal(
                value.diagnostic_action_candidate,
                null
            );

            break;

        case "hp_sensitive":

            assert.equal(
                value.classification,
                "held"
            );

            assert.equal(
                value.next_requirement,
                "request_more_precise_hp_observation"
            );

            assert.equal(
                value.diagnostic_action_candidate,
                null
            );

            break;

        case "sampled_action_candidate":

            assert.equal(
                value.classification,
                "diagnostic_candidate_available"
            );

            assert.equal(
                value.next_requirement,
                "review_diagnostic_candidate"
            );

            assert.deepEqual(
                value.diagnostic_action_candidate,
                value.evaluation.diagnostic_action_candidate
            );

            break;

        default:

            throw new Error(
                "Unsupported evaluation classification"
            );
    }

    return true;
}

async function resolveGuardedStrategy(input, context) {
    const result = baseResult();

    try {
        // Copy the transport input before any async work.
        const raw = Buffer.isBuffer(input)
            ? Buffer.from(input)
            : input;

        const prepared = prepareStrategyObservation(raw);

        result.capture =
            structuredClone(prepared.capture);

        const copiedContext =
            context === undefined
                ? undefined
                : structuredClone(context);

        const fallback = await resolveStrategyFallback(
            raw,
            copiedContext
        );

        validateFallbackResult(
            raw,
            prepared,
            fallback
        );

        result.classification =
            fallback.classification;

        result.next_requirement =
            fallback.next_requirement;

        result.reasons = [
            ...fallback.observation_reasons,
            ...fallback.evaluation_reasons
        ];

        if (fallback.evaluation !== null) {
            result.result_guard_passed = true;
        }

        // Export only explicitly permitted diagnostic fields.
        // Never forward raw evaluation objects or evidence.
        if (
            fallback.classification ===
                "diagnostic_candidate_available"
        ) {
            const candidate =
                fallback.diagnostic_action_candidate;

            result.diagnostic_action_candidate = {
                action: candidate.action,
                name: candidate.name,
                minimum_sampled_score:
                    candidate.minimum_sampled_score,
                maximum_sampled_score:
                    candidate.maximum_sampled_score
            };
        }

        return result;

    } catch {

        const rejected = baseResult();

        rejected.capture = result.capture;

        rejected.reasons.push(
            "guarded_strategy_rejected"
        );

        return rejected;
    }
}

module.exports = Object.freeze({
    resolveGuardedStrategy
});
