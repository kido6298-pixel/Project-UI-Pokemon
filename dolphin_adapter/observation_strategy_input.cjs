"use strict";

const {
    receiveObservation
} = require("./observation_transport.cjs");

function prepareStrategyObservation(input) {
    const observation = receiveObservation(input);

    const own = observation.own;
    const enemy = observation.enemy;
    const capture = observation.capture;
    const message = observation.message;

    const reasons = [];

    const supportedScreen =
        observation.screen === "battle_command" ||
        observation.screen === "battle_move";

    if (!supportedScreen) {
        reasons.push("unsupported_strategy_screen");
    }

    if (
        message.actor_candidate !== null ||
        message.move_candidate !== null
    ) {
        reasons.push("message_recognition_present");
    }

    if (
        own.species === null ||
        own.current_hp === null ||
        own.max_hp === null
    ) {
        reasons.push("own_state_unavailable");
    } else if (own.current_hp === 0) {
        reasons.push("own_fainted");
    }

    if (enemy.species === null) {
        reasons.push("enemy_species_unavailable");
    }

    if (
        enemy.subject_id === null ||
        enemy.appearance_id === null
    ) {
        reasons.push("enemy_identity_unavailable");
    }

    if (enemy.current_hp_range === null) {
        reasons.push("current_enemy_hp_unavailable");
    } else if (enemy.current_hp_range[0] <= 0) {
        reasons.push("enemy_zero_hp_not_excluded");
    }

    if (enemy.reference_is_stale) {
        reasons.push("stale_enemy_hp_reference");
    }

    const candidateAvailable = reasons.length === 0;

    const result = {
        schema_version: 1,
        mode: "read_only_strategy_observation",

        classification: candidateAvailable
            ? "diagnostic_input_candidate"
            : "held",

        diagnostic_input_available: candidateAvailable,

        capture: {
            battle_id: capture.battle_id,
            stream_id: capture.stream_id,
            sequence: capture.sequence,
            image_sha256: capture.image_sha256
        },

        screen: observation.screen,

        strategy_candidate: candidateAvailable ? {
            own: {
                species: own.species,
                current_hp: own.current_hp,
                max_hp: own.max_hp
            },
            enemy: {
                species: enemy.species,
                subject_id: enemy.subject_id,
                appearance_id: enemy.appearance_id,
                hp_percent_range: [
                    ...enemy.current_hp_range
                ]
            }
        } : null,

        diagnostics: {
            last_available_reference:
                enemy.last_available_reference,
            reference_is_stale:
                enemy.reference_is_stale,
            continuity_confirmed:
                capture.continuity_confirmed,
            message_candidate: {
                ...message
            }
        },

        reasons,

        diagnostic_only: true,
        formal_evidence: null,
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

    return result;
}

module.exports = Object.freeze({
    prepareStrategyObservation
});
