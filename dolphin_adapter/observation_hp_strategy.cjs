"use strict";

const {
    prepareStrategyObservation
} = require("./observation_strategy_input.cjs");

const MAX_SCENARIOS = 3;

function buildHPScenarios(range) {
    if (
        !Array.isArray(range) ||
        range.length !== 2 ||
        !range.every(Number.isFinite) ||
        range[0] <= 0 ||
        range[1] > 100 ||
        range[0] > range[1]
    ) {
        throw new TypeError("Invalid HP range");
    }

    const [lower, upper] = range;

    const samples = [
        lower,
        lower + (upper - lower) / 2,
        upper
    ];

    const scenarios = new Map();

    for (const sample of samples) {
        const effective = Math.max(
            1, Math.round(sample)
        );

        if (!scenarios.has(effective)) {
            scenarios.set(effective, {
                effective_hp_percent: effective,
                sampled_hp_percentages: []
            });
        }

        const entry = scenarios.get(effective);

        if (!entry.sampled_hp_percentages.includes(sample)) {
            entry.sampled_hp_percentages.push(sample);
        }
    }

    return [...scenarios.values()];
}

function baseResult(prepared) {
    return {
        schema_version: 1,
        mode: "diagnostic_hp_strategy_evaluation",
        capture: structuredClone(prepared.capture),
        classification: "held",
        observed_hp_range: null,
        scenarios: [],
        evaluated_scenario_count: 0,
        evaluation_attempt_count: 0,
        sampled_actions_agree: false,
        diagnostic_action_candidate: null,
        reasons: [...prepared.reasons],
        diagnostic_only: true,
        formal_evidence: null,
        full_range_coverage_verified: false,
        actual_hp_verified: false,
        capture_provenance_verified: false,
        continuity_verified: false,
        identity_verified: false,
        recognition_calibrated: false,
        hp_calibrated: false,
        event_coverage_confirmed: false,
        formal_evidence_authorized: false,
        probability_update_authorized: false,
        formal_candidate_elimination_authorized: false,
        usable_for_inference: false,
        posterior_update_authorized: false,
        strategy_evaluation_authorized: false,
        ready_for_ai: false,
        execution_authorized: false,
        ready_for_execution: false
    };
}

function validateEvaluation(value) {
    if (
        !value ||
        typeof value !== "object" ||
        value.execution_authorized !== false ||
        value.posterior_used !== false ||
        typeof value.action !== "string" ||
        !/^(move [1-4]|switch [1-3])$/.test(value.action) ||
        typeof value.name !== "string" ||
        value.name.trim().length === 0 ||
        !Number.isFinite(value.score)
    ) {
        throw new TypeError(
            "Invalid diagnostic evaluator result"
        );
    }

    return {
        action: value.action,
        name: value.name,
        score: value.score
    };
}

async function evaluateObservationHP(input, evaluator) {
    const prepared = prepareStrategyObservation(input);
    const result = baseResult(prepared);

    if (!prepared.diagnostic_input_available) {
        return result;
    }

    if (typeof evaluator !== "function") {
        result.reasons.push("evaluator_unavailable");
        return result;
    }

    const candidate = prepared.strategy_candidate;
    const range = candidate.enemy.hp_percent_range;

    result.observed_hp_range = [...range];

    const scenarios = buildHPScenarios(range);

    if (scenarios.length > MAX_SCENARIOS) {
        throw new Error("Scenario budget exceeded");
    }

    for (const scenario of scenarios) {
        try {
            result.evaluation_attempt_count++;

            const evaluated = await evaluator({
                capture: structuredClone(prepared.capture),
                own: structuredClone(candidate.own),
                enemy: structuredClone(candidate.enemy),
                assumed_enemy_hp_percent:
                    scenario.effective_hp_percent,
                diagnostic_only: true,
                execution_authorized: false,
                ready_for_execution: false
            });

            const decision = validateEvaluation(evaluated);

            result.scenarios.push({
                ...structuredClone(scenario),
                ...decision
            });

            result.evaluated_scenario_count++;

        } catch (error) {
            result.reasons.push("scenario_evaluation_failed");
            return result;
        }
    }

    const first = result.scenarios[0];

    const agree = result.scenarios.every(
        scenario =>
            scenario.action === first.action &&
            scenario.name === first.name
    );

    result.sampled_actions_agree = agree;

    if (!agree) {
        result.classification = "hp_sensitive";
        result.reasons.push("sampled_actions_disagree");
        return result;
    }

    result.classification = "sampled_action_candidate";

    result.diagnostic_action_candidate = {
        action: first.action,
        name: first.name,
        minimum_sampled_score: Math.min(
            ...result.scenarios.map(s => s.score)
        ),
        maximum_sampled_score: Math.max(
            ...result.scenarios.map(s => s.score)
        )
    };

    result.reasons.push(
        "sampled_agreement_only",
        "hp_calibration_unverified",
        "live_context_unverified"
    );

    return result;
}

module.exports = Object.freeze({
    MAX_SCENARIOS,
    buildHPScenarios,
    evaluateObservationHP
});
