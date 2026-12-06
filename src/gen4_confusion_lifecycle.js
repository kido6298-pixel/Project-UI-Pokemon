"use strict";

const {Dex} = require("pokemon-showdown");

const dex = Dex.mod("gen4");

const INITIAL_COUNTERS = Object.freeze([2, 3, 4, 5]);

const STATE_KEYS = Object.freeze([
    "currentHP",
    "ability",
    "abilitySuppressed",
    "confused",
    "confusionState"
]);

function isObject(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function exactKeys(value, keys) {
    return isObject(value) &&
        Object.keys(value).length === keys.length &&
        keys.every(key => Object.hasOwn(value, key));
}

function validState(state) {
    if (!exactKeys(state, STATE_KEYS)) {
        return false;
    }

    if (
        !Number.isInteger(state.currentHP) ||
        state.currentHP < 0 ||
        state.currentHP > 714 ||
        typeof state.ability !== "string" ||
        typeof state.abilitySuppressed !== "boolean" ||
        typeof state.confused !== "boolean"
    ) {
        return false;
    }

    const ability = dex.abilities.get(state.ability);

    if (
        !ability.exists ||
        ability.gen > 4
    ) {
        return false;
    }

    if (!state.confused) {
        return state.confusionState === null;
    }

    return exactKeys(
        state.confusionState,
        ["time"]
    ) &&
        Number.isInteger(state.confusionState.time) &&
        state.confusionState.time >= 1 &&
        state.confusionState.time <= 5;
}

function hasOwnTempo(state) {
    return !state.abilitySuppressed &&
        dex.abilities.get(state.ability).id ===
            "owntempo";
}

function clearConfusion(state) {
    const next = structuredClone(state);

    next.confused = false;
    next.confusionState = null;

    return next;
}

function branch(state, probability, reason, extra = {}) {
    return {
        state: structuredClone(state),
        probability,
        reason,
        confusionApplied: false,
        confusionRemoved: false,
        confusionSelfHit: false,
        confusionDamageRequired: false,
        confusionDamageBasePower: null,
        actionBlockedByConfusion: false,
        ...extra
    };
}

function result(status, reason, outcomes = []) {
    return {
        status,
        reason,
        outcomes,
        probabilitySum:
            status === "evaluated"
                ? outcomes.reduce(
                    (sum, outcome) =>
                        sum + outcome.probability,
                    0
                )
                : null,
        diagnosticOnly: true,
        confusionLifecycleCalculated:
            status === "evaluated",
        liveStateMutationApplied: false,
        selfDamageCalculated: false,
        overallActionLegalityCalculated: false,
        actionRestrictionOrderCalculated: false,
        naturalTriggerTimingCalculated: false,
        executionAuthorized: false,
        formalEvidenceAuthorized: false,
        productionSelectionAuthorized: false,
        turnOutcomeCalculated: false,
        battleResultCalculated: false
    };
}

function held(reason) {
    return result("held", reason);
}

function evaluated(reason, outcomes) {
    if (
        outcomes.length === 0 ||
        outcomes.some(outcome =>
            !validState(outcome.state) ||
            !Number.isFinite(outcome.probability) ||
            outcome.probability <= 0 ||
            outcome.probability > 1
        ) ||
        Math.abs(
            outcomes.reduce(
                (sum, outcome) =>
                    sum + outcome.probability,
                0
            ) - 1
        ) > 1e-12
    ) {
        return held("invalid_generated_transition");
    }

    return result("evaluated", reason, outcomes);
}

function unchanged(state, reason) {
    return evaluated(
        reason,
        [branch(state, 1, reason)]
    );
}

function removed(state, reason) {
    return evaluated(
        reason,
        [branch(
            clearConfusion(state),
            1,
            reason,
            {confusionRemoved: true}
        )]
    );
}

// This function evaluates an already identified
// confusion application boundary.
// Move hit resolution is handled externally.

function evaluateConfusionApplication(input) {
    if (!exactKeys(input, [
        "state",
        "origin",
        "applicationBoundaryConfirmed",
        "safeguard",
        "externalApplicationBlocked"
    ])) {
        return held("invalid_input");
    }

    const state = input.state;

    if (!validState(state)) {
        return held("invalid_state");
    }

    if (
        !["self", "opponent"].includes(input.origin) ||
        input.applicationBoundaryConfirmed !== true ||
        typeof input.safeguard !== "boolean" ||
        typeof input.externalApplicationBlocked !==
            "boolean"
    ) {
        return held("unknown_application_context");
    }

    if (state.currentHP === 0) {
        return unchanged(state, "target_fainted");
    }

    if (state.confused) {
        return unchanged(
            state,
            "existing_confusion_preserved"
        );
    }

    if (hasOwnTempo(state)) {
        return unchanged(
            state,
            "own_tempo_prevention"
        );
    }

    if (
        input.origin === "opponent" &&
        input.safeguard
    ) {
        return unchanged(
            state,
            "safeguard_prevention"
        );
    }

    if (input.externalApplicationBlocked) {
        return unchanged(
            state,
            "external_application_prevention"
        );
    }

    const outcomes = INITIAL_COUNTERS.map(time => {
        const next = structuredClone(state);

        next.confused = true;
        next.confusionState = {time};

        return branch(
            next,
            1 / INITIAL_COUNTERS.length,
            "confusion_started",
            {confusionApplied: true}
        );
    });

    return evaluated(
        "confusion_application",
        outcomes
    );
}

// Only the isolated confusion BeforeMove boundary.
// No assumption is made about sleep, paralysis,
// flinching or other earlier action restrictions.

function evaluateConfusionBeforeMove(input) {
    if (!exactKeys(input, [
        "state",
        "confusionBoundaryReached"
    ])) {
        return held("invalid_input");
    }

    const state = input.state;

    if (!validState(state)) {
        return held("invalid_state");
    }

    if (input.confusionBoundaryReached !== true) {
        return held("confusion_boundary_unconfirmed");
    }

    if (state.currentHP === 0) {
        return unchanged(state, "target_fainted");
    }

    if (!state.confused) {
        return unchanged(state, "not_confused");
    }

    // Own Tempo removal belongs to its Update event.
    // An unresolved ordering conflict must not be
    // silently converted into a successful action.

    if (hasOwnTempo(state)) {
        return held("own_tempo_update_unresolved");
    }

    const next = structuredClone(state);

    next.confusionState.time--;

    if (next.confusionState.time === 0) {
        return removed(
            state,
            "confusion_expired"
        );
    }

    return evaluated(
        "confusion_action_check",
        [
            branch(
                next,
                0.5,
                "action_not_blocked_by_confusion"
            ),
            branch(
                next,
                0.5,
                "confusion_self_hit",
                {
                    confusionSelfHit: true,
                    confusionDamageRequired: true,
                    confusionDamageBasePower: 40,
                    actionBlockedByConfusion: true
                }
            )
        ]
    );
}

function evaluateConfusionUpdate(input) {
    if (!exactKeys(input, [
        "state",
        "updateBoundaryConfirmed"
    ])) {
        return held("invalid_input");
    }

    const state = input.state;

    if (!validState(state)) {
        return held("invalid_state");
    }

    if (input.updateBoundaryConfirmed !== true) {
        return held("update_boundary_unconfirmed");
    }

    if (state.currentHP === 0) {
        return unchanged(state, "target_fainted");
    }

    if (state.confused && hasOwnTempo(state)) {
        return removed(
            state,
            "own_tempo_removed_confusion"
        );
    }

    return unchanged(
        state,
        "no_confusion_update_required"
    );
}

// Ordinary confirmed switch only.
// Baton Pass and other volatile transfers are held.

function evaluateConfusionSwitchOut(input) {
    if (!exactKeys(input, [
        "state",
        "switchConfirmed",
        "volatileTransfer"
    ])) {
        return held("invalid_input");
    }

    const state = input.state;

    if (!validState(state)) {
        return held("invalid_state");
    }

    if (
        input.switchConfirmed !== true ||
        input.volatileTransfer !== false
    ) {
        return held("switch_context_unresolved");
    }

    if (!state.confused) {
        return unchanged(state, "not_confused");
    }

    return removed(
        state,
        "ordinary_switch_removed_confusion"
    );
}

module.exports = {
    INITIAL_COUNTERS,
    evaluateConfusionApplication,
    evaluateConfusionBeforeMove,
    evaluateConfusionUpdate,
    evaluateConfusionSwitchOut
};
