"use strict";

const assert = require("node:assert/strict");

const {
    SAFETY_FLAGS
} = require("./observation_input.cjs");

const {
    prepareStrategyObservation
} = require("./observation_strategy_input.cjs");

const {
    buildHPScenarios
} = require("./observation_hp_strategy.cjs");

const EXTRA_FLAGS = Object.freeze([
    "full_range_coverage_verified",
    "actual_hp_verified",
    "posterior_update_authorized",
    "strategy_evaluation_authorized",
    "ready_for_ai",
    "live_context_verified",
    "context_binding_verified"
]);

function validateStrategyResult(input, result) {
    const prepared = prepareStrategyObservation(input);

    assert(result && typeof result === "object");
    assert(!Array.isArray(result));

    assert.equal(result.schema_version, 1);

    assert.equal(
        result.mode,
        "diagnostic_hp_strategy_evaluation"
    );

    assert.equal(
        result.evaluation_context,
        "offline_diagnostic_fixture"
    );

    assert.equal(result.diagnostic_only, true);
    assert.equal(result.formal_evidence, null);

    for (const flag of [
        ...SAFETY_FLAGS,
        ...EXTRA_FLAGS
    ]) {
        assert.equal(result[flag], false, flag);
    }

    assert.deepEqual(
        result.capture,
        prepared.capture
    );

    assert(Array.isArray(result.reasons));

    assert(result.reasons.every(
        reason =>
            typeof reason === "string" &&
            reason.trim().length > 0
    ));

    assert(Array.isArray(result.scenarios));

    assert(Number.isInteger(
        result.evaluated_scenario_count
    ));

    assert(Number.isInteger(
        result.evaluation_attempt_count
    ));

    assert.equal(
        result.evaluated_scenario_count,
        result.scenarios.length
    );

    assert(result.evaluated_scenario_count >= 0);

    assert(
        result.evaluation_attempt_count >=
        result.evaluated_scenario_count
    );

    assert(result.evaluation_attempt_count <= 3);

    assert(
        typeof result.sampled_actions_agree === "boolean"
    );

    const classification = result.classification;

    assert([
        "held",
        "hp_sensitive",
        "sampled_action_candidate"
    ].includes(classification));

    if (!prepared.diagnostic_input_available) {
        assert.equal(classification, "held");
        assert.equal(result.observed_hp_range, null);
        assert.equal(result.evaluated_scenario_count, 0);
        assert.equal(result.evaluation_attempt_count, 0);
        assert.equal(result.sampled_actions_agree, false);
        assert.equal(result.diagnostic_action_candidate, null);

        for (const reason of prepared.reasons) {
            assert(result.reasons.includes(reason));
        }

        return true;
    }

    const range =
        prepared.strategy_candidate.enemy.hp_percent_range;

    const expected = buildHPScenarios(range);

    if (result.observed_hp_range === null) {
        assert.equal(classification, "held");
        assert.equal(result.evaluated_scenario_count, 0);
        assert.equal(result.evaluation_attempt_count, 0);
    } else {
        assert.deepEqual(
            result.observed_hp_range,
            range
        );
    }

    assert(
        result.evaluation_attempt_count <=
        expected.length
    );

    for (let i = 0; i < result.scenarios.length; i++) {
        const actual = result.scenarios[i];
        const sample = expected[i];

        assert(sample);

        assert.deepEqual(
            actual.effective_hp_percent,
            sample.effective_hp_percent
        );

        assert.deepEqual(
            actual.sampled_hp_percentages,
            sample.sampled_hp_percentages
        );

        assert.equal(typeof actual.action, "string");

        assert(
            /^(move [1-4]|switch [1-3])$/.test(
                actual.action
            )
        );

        assert.equal(typeof actual.name, "string");
        assert(actual.name.trim().length > 0);
        assert(Number.isFinite(actual.score));
    }

    if (classification === "held") {
        assert.equal(result.sampled_actions_agree, false);
        assert.equal(result.diagnostic_action_candidate, null);

        assert(
            result.evaluation_attempt_count -
            result.evaluated_scenario_count <= 1
        );

        assert(
            result.evaluated_scenario_count <
            expected.length
        );

        assert(result.reasons.length > 0);

        return true;
    }

    assert.deepEqual(result.observed_hp_range, range);

    assert.equal(
        result.evaluated_scenario_count,
        expected.length
    );

    assert.equal(
        result.evaluation_attempt_count,
        expected.length
    );

    const first = result.scenarios[0];

    const agree = result.scenarios.every(
        scenario =>
            scenario.action === first.action &&
            scenario.name === first.name
    );

    assert.equal(
        result.sampled_actions_agree,
        agree
    );

    if (classification === "hp_sensitive") {
        assert.equal(agree, false);
        assert.equal(result.diagnostic_action_candidate, null);

        assert(
            result.reasons.includes(
                "sampled_actions_disagree"
            )
        );

        return true;
    }

    assert.equal(agree, true);

    assert.deepEqual(
        result.diagnostic_action_candidate,
        {
            action: first.action,
            name: first.name,

            minimum_sampled_score: Math.min(
                ...result.scenarios.map(s => s.score)
            ),

            maximum_sampled_score: Math.max(
                ...result.scenarios.map(s => s.score)
            )
        }
    );

    return true;
}

function inspectStrategyResult(input, result) {
    try {
        validateStrategyResult(input, result);

        return {
            valid: true,
            classification: "diagnostic_result_valid",
            result: structuredClone(result),
            formal_evidence: null,
            execution_authorized: false,
            ready_for_execution: false
        };

    } catch {
        return {
            valid: false,
            classification: "invalid_strategy_result",
            result: null,
            formal_evidence: null,
            execution_authorized: false,
            ready_for_execution: false
        };
    }
}

module.exports = Object.freeze({
    validateStrategyResult,
    inspectStrategyResult
});
