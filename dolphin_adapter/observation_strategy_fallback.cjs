"use strict";

const {
    prepareStrategyObservation
} = require("./observation_strategy_input.cjs");

const {
    evaluateOfflineObservation
} = require("./observation_strategy_bridge.cjs");

const {
    SAFETY_FLAGS
} = require("./observation_input.cjs");

function baseResult() {
    return {
        schema_version: 1,
        mode: "diagnostic_strategy_fallback",
        classification: "held",
        next_requirement: "safe_stop",
        capture: null,
        observation_reasons: [],
        evaluation_reasons: [],
        evaluation: null,
        diagnostic_action_candidate: null,
        diagnostic_only: true,
        formal_evidence: null,

        ...Object.fromEntries(
            SAFETY_FLAGS.map(flag => [flag,false])
        ),

        posterior_update_authorized: false,
        strategy_evaluation_authorized: false,
        ready_for_ai: false,
        recapture_authorized: false,
        retry_authorized: false,
        automatic_retry: false,
        controller_operation_authorized: false,
        live_context_verified: false,
        context_binding_verified: false
    };
}

function classifyObservationHold(prepared) {
    const reasons = prepared.reasons;

    if (
        prepared.screen === "battle_switch" ||
        reasons.includes("own_fainted")
    ) {
        return "review_replacement_state";
    }

    if (
        reasons.includes("message_recognition_present")
    ) {
        return "wait_for_stable_screen";
    }

    if (
        reasons.includes("unsupported_strategy_screen")
    ) {
        return "review_screen_state";
    }

    if (
        reasons.includes("enemy_species_unavailable") ||
        reasons.includes("enemy_identity_unavailable")
    ) {
        return "revalidate_identity";
    }

    if (
        reasons.includes("own_state_unavailable") ||
        reasons.includes("current_enemy_hp_unavailable") ||
        reasons.includes("enemy_zero_hp_not_excluded") ||
        reasons.includes("stale_enemy_hp_reference")
    ) {
        return "request_fresh_observation";
    }

    return "safe_stop";
}

async function resolveStrategyFallback(input, context) {
    const result = baseResult();

    let prepared;

    try {
        prepared = prepareStrategyObservation(input);
    } catch {
        result.observation_reasons.push(
            "invalid_observation_input"
        );

        return result;
    }

    result.capture = structuredClone(prepared.capture);

    result.observation_reasons = [
        ...prepared.reasons
    ];

    if (!prepared.diagnostic_input_available) {
        result.next_requirement =
            classifyObservationHold(prepared);

        return result;
    }

    if (
        !context ||
        context.mode !== "offline_diagnostic_fixture"
    ) {
        result.next_requirement =
            "review_offline_context";

        result.evaluation_reasons.push(
            "offline_context_unavailable"
        );

        return result;
    }

    // Reject inconsistent capture context before evaluation.
    const captureFields = [
        "battle_id",
        "stream_id",
        "sequence",
        "image_sha256"
    ];

    if (
        !context.capture ||
        typeof context.capture !== "object" ||
        Array.isArray(context.capture) ||
        captureFields.some(
            field =>
                !Object.hasOwn(context.capture,field) ||
                context.capture[field] !==
                    prepared.capture[field]
        )
    ) {
        result.next_requirement = "safe_stop";

        result.evaluation_reasons.push(
            "offline_capture_context_mismatch"
        );

        return result;
    }

    let evaluation;

    try {
        evaluation = await evaluateOfflineObservation(
            input,
            context
        );

        if (
            evaluation.diagnostic_only !== true ||
            evaluation.formal_evidence !== null ||
            evaluation.execution_authorized !== false ||
            evaluation.ready_for_execution !== false ||
            evaluation.ready_for_ai !== false ||
            evaluation.posterior_update_authorized !== false ||
            evaluation.strategy_evaluation_authorized !== false ||
            evaluation.live_context_verified !== false ||
            evaluation.context_binding_verified !== false ||
            SAFETY_FLAGS.some(
                flag => evaluation[flag] !== false
            )
        ) {
            throw new Error("Unsafe evaluation result");
        }

        result.evaluation =
            structuredClone(evaluation);

        result.evaluation_reasons = [
            ...evaluation.reasons
        ];

    } catch {
        result.evaluation = null;

        result.evaluation_reasons.push(
            "evaluation_failed_or_unsafe"
        );

        return result;
    }

    if (
        evaluation.classification === "hp_sensitive"
    ) {
        result.next_requirement =
            "request_more_precise_hp_observation";

        return result;
    }

    if (
        evaluation.classification !==
            "sampled_action_candidate" ||
        evaluation.sampled_actions_agree !== true ||
        evaluation.evaluated_scenario_count < 1 ||
        evaluation.evaluated_scenario_count > 3 ||
        !evaluation.diagnostic_action_candidate
    ) {
        return result;
    }

    result.classification =
        "diagnostic_candidate_available";

    result.next_requirement =
        "review_diagnostic_candidate";

    result.diagnostic_action_candidate =
        structuredClone(
            evaluation.diagnostic_action_candidate
        );

    return result;
}

module.exports = Object.freeze({
    resolveStrategyFallback
});
