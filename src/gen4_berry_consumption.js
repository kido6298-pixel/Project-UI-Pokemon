"use strict";

const {Dex} = require("pokemon-showdown");

const {
    RECOVERY_BERRIES,
    STATUS_BERRIES,
    STAT_BERRIES,
    evaluateBerryEligibility
} = require("./gen4_berry_eligibility");

const {
    calculateRecoveryBerryEffect
} = require("./gen4_berry_effect");

const {
    calculateStatusBerryEffect
} = require("./gen4_berry_status_effect");

const {
    STATS,
    calculateStatBerryEffect
} = require("./gen4_berry_stat_effect");

const {
    evaluateConfusionApplication
} = require("./gen4_confusion_lifecycle");

const dex = Dex.mod("gen4");

const ALL_STATS = Object.freeze([
    ...STATS, "accuracy", "evasion"
]);

const STATE_KEYS = Object.freeze([
    "currentHP",
    "maxHP",
    "baseMaxHP",
    "item",
    "ability",
    "nature",
    "abilitySuppressed",
    "itemSuppressed",
    "embargo",
    "gluttonyActive",
    "status",
    "toxicCounter",
    "sleepState",
    "confused",
    "confusionState",
    "boosts",
    "focusEnergy"
]);

const SUPPORTED = Object.freeze([
    ...RECOVERY_BERRIES,
    ...Object.keys(STATUS_BERRIES),
    ...Object.keys(STAT_BERRIES),
    "lansatberry",
    "starfberry"
]);

function isObject(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function id(value) {
    return typeof value === "string"
        ? value.toLowerCase().replace(/[^a-z0-9]/g, "")
        : null;
}

function exactKeys(value, keys) {
    return isObject(value) &&
        Object.keys(value).length === keys.length &&
        keys.every(key => Object.hasOwn(value, key));
}

function result(status, reason, extra = {}) {
    return {
        status,
        reason,
        berry: null,
        category: null,
        eligibility: null,
        outcomes: [],
        probabilitySum: null,
        ...extra,
        diagnosticOnly: true,
        consumptionCalculated: status === "evaluated",
        stateTransitionCalculated: status === "evaluated",
        liveStateMutationApplied: false,
        executionAuthorized: false,
        formalEvidenceAuthorized: false,
        productionSelectionAuthorized: false,
        naturalTriggerTimingCalculated: false,
        effectiveStatCalculated: false,
        criticalHitChanceCalculated: false,
        turnOutcomeCalculated: false,
        battleResultCalculated: false
    };
}

function held(reason, extra = {}) {
    return result("held", reason, extra);
}

function validState(state) {
    if (!exactKeys(state, STATE_KEYS)) {
        return false;
    }

    if (
        !Number.isInteger(state.currentHP) ||
        !Number.isInteger(state.maxHP) ||
        !Number.isInteger(state.baseMaxHP) ||
        state.currentHP < 0 ||
        state.maxHP < 1 ||
        state.maxHP > 714 ||
        state.baseMaxHP < 1 ||
        state.baseMaxHP > 714 ||
        state.currentHP > state.maxHP
    ) {
        return false;
    }

    if (
        typeof state.item !== "string" ||
        typeof state.ability !== "string" ||
        typeof state.nature !== "string"
    ) {
        return false;
    }

    if (!["", "brn", "psn", "tox", "par", "slp", "frz"]
        .includes(state.status)) {
        return false;
    }

    for (const key of [
        "abilitySuppressed",
        "itemSuppressed",
        "embargo",
        "gluttonyActive",
        "confused",
        "focusEnergy"
    ]) {
        if (typeof state[key] !== "boolean") {
            return false;
        }
    }

    if (
        !Number.isInteger(state.toxicCounter) ||
        state.toxicCounter < 0 ||
        state.toxicCounter > 15 ||
        (
            state.status !== "tox" &&
            state.toxicCounter !== 0
        )
    ) {
        return false;
    }

    if (state.status === "slp") {
        if (!isObject(state.sleepState)) {
            return false;
        }
    } else if (state.sleepState !== null) {
        return false;
    }

    if (state.confused) {
        if (!isObject(state.confusionState)) {
            return false;
        }
    } else if (state.confusionState !== null) {
        return false;
    }

    if (!exactKeys(state.boosts, ALL_STATS)) {
        return false;
    }

    return ALL_STATS.every(stat =>
        Number.isInteger(state.boosts[stat]) &&
        state.boosts[stat] >= -6 &&
        state.boosts[stat] <= 6
    );
}

function evaluateBerryConsumption(input) {
    if (!exactKeys(input, [
        "state",
        "boundary",
        "externalConsumptionBlocked",
        "externalBoostInteraction",
        "confusionResolution"
    ])) {
        return held("invalid_input");
    }

    if (!validState(input.state)) {
        return held("invalid_or_incomplete_state");
    }

    if (!["update", "after_set_status"]
        .includes(input.boundary)) {
        return held("unsupported_boundary");
    }

    const state = input.state;
    const berry = id(state.item);

    if (
        typeof input.externalConsumptionBlocked !==
            "boolean" ||
        typeof input.externalBoostInteraction !==
            "boolean"
    ) {
        return held("unknown_external_interaction");
    }

    if (![
        "not_required",
        "blocked",
        "resolve"
    ].includes(input.confusionResolution)) {
        return held("unsupported_confusion_resolution");
    }

    function makeOutcome(
        nextState,
        probability,
        consumed,
        reason,
        details = {}
    ) {
        return {
            state: structuredClone(nextState),
            probability,
            reason,
            consumedItem: consumed ? berry : null,
            itemConsumed: consumed,
            hpChange:
                nextState.currentHP - state.currentHP,
            statusChanged:
                nextState.status !== state.status,
            confusionChanged:
                nextState.confused !== state.confused,
            focusEnergyChanged:
                nextState.focusEnergy !== state.focusEnergy,
            ...details
        };
    }

    function evaluated(
        reason,
        category,
        eligibility,
        outcomes
    ) {
        const probabilitySum = outcomes.reduce(
            (sum, branch) => sum + branch.probability,
            0
        );

        if (
            outcomes.length === 0 ||
            outcomes.some(branch =>
                !Number.isFinite(branch.probability) ||
                branch.probability <= 0 ||
                branch.probability > 1 ||
                !validState(branch.state)
            ) ||
            Math.abs(probabilitySum - 1) > 1e-12
        ) {
            return held("invalid_generated_transition");
        }

        return result("evaluated", reason, {
            berry,
            category,
            eligibility,
            outcomes,
            probabilitySum
        });
    }

    function unchanged(reason, category = null, eligibility = null) {
        return evaluated(
            reason,
            category,
            eligibility,
            [makeOutcome(state, 1, false, reason)]
        );
    }

    if (state.item === "") {
        return unchanged("no_held_item");
    }

    const item = dex.items.get(berry);

    if (!item.exists || item.gen > 4) {
        return held("unknown_or_unsupported_item", {
            berry
        });
    }

    if (!item.isBerry) {
        return unchanged("not_a_berry");
    }

    if (!SUPPORTED.includes(berry)) {
        return held("unsupported_berry_trigger", {
            berry
        });
    }

    const common = {
        currentHP: state.currentHP,
        maxHP: state.maxHP,
        item: berry,
        ability: state.ability,
        abilitySuppressed: state.abilitySuppressed,
        itemSuppressed: state.itemSuppressed,
        embargo: state.embargo,
        gluttonyActive: state.gluttonyActive,
        status: state.status,
        confused: state.confused,
        boundary: input.boundary
    };

    const eligibility =
        evaluateBerryEligibility(common);

    if (eligibility.status !== "evaluated") {
        return held("eligibility_held", {
            berry,
            eligibility
        });
    }

    const category = eligibility.category;

    if (!eligibility.eligible) {
        return unchanged(
            "not_eligible",
            category,
            eligibility
        );
    }

    let effect;

    if (RECOVERY_BERRIES.includes(berry)) {
        effect = calculateRecoveryBerryEffect({
            ...common,
            baseMaxHP: state.baseMaxHP,
            nature: state.nature,
            externalConsumptionBlocked:
                input.externalConsumptionBlocked
        });
    } else if (Object.hasOwn(STATUS_BERRIES, berry)) {
        effect = calculateStatusBerryEffect({
            ...common,
            externalConsumptionBlocked:
                input.externalConsumptionBlocked
        });
    } else {
        effect = calculateStatBerryEffect({
            ...common,
            boosts: {...state.boosts},
            focusEnergy: state.focusEnergy,
            externalConsumptionBlocked:
                input.externalConsumptionBlocked,
            externalBoostInteraction:
                input.externalBoostInteraction
        });
    }

    if (
        effect.status !== "evaluated" ||
        typeof effect.itemConsumptionRequired !==
            "boolean"
    ) {
        return held("effect_held", {
            berry,
            category,
            eligibility,
            effect
        });
    }

    if (!effect.itemConsumptionRequired) {
        return unchanged(
            "consumption_not_required",
            category,
            eligibility
        );
    }

    function consumedState() {
        const next = structuredClone(state);
        next.item = "";
        return next;
    }

    if (RECOVERY_BERRIES.includes(berry)) {
        const next = consumedState();

        next.currentHP = effect.afterHP;

        // Opt-in integration with the verified confusion lifecycle.
        // Flavor berry confusion originates from the holder itself.
        if (
            effect.confusionRequested &&
            !state.confused &&
            input.confusionResolution === "resolve"
        ) {
            const confusion = evaluateConfusionApplication({
                state: {
                    currentHP: next.currentHP,
                    ability: next.ability,
                    abilitySuppressed: next.abilitySuppressed,
                    confused: next.confused,
                    confusionState: next.confusionState
                },
                origin: "self",
                applicationBoundaryConfirmed: true,
                safeguard: false,
                externalApplicationBlocked: false
            });

            if (confusion.status !== "evaluated") {
                return held("confusion_lifecycle_held", {
                    berry,
                    category,
                    eligibility,
                    effect,
                    confusion
                });
            }

            const outcomes = confusion.outcomes.map(branch => {
                const resolved = structuredClone(next);

                resolved.confused = branch.state.confused;
                resolved.confusionState = structuredClone(
                    branch.state.confusionState
                );

                return makeOutcome(
                    resolved,
                    branch.probability,
                    true,
                    effect.reason,
                    {
                        requestedHealing:
                            effect.requestedHealing,
                        actualHealing:
                            effect.actualHealing,
                        confusionRequested: true,
                        confusionAlreadyActive: false,
                        confusionBlocked:
                            !branch.confusionApplied,
                        confusionApplied:
                            branch.confusionApplied,
                        confusionResolutionReason:
                            branch.reason
                    }
                );
            });

            return evaluated(
                "recovery_berry_transition",
                category,
                eligibility,
                outcomes
            );
        }

        // A new confusion duration must be resolved
        // by a dedicated confusion lifecycle module.
        // Do not invent a duration or silently omit it.

        if (
            effect.confusionRequested &&
            !state.confused &&
            input.confusionResolution !== "blocked"
        ) {
            return held(
                "new_confusion_resolution_required",
                {
                    berry,
                    category,
                    eligibility,
                    effect
                }
            );
        }

        return evaluated(
            "recovery_berry_transition",
            category,
            eligibility,
            [makeOutcome(
                next,
                1,
                true,
                effect.reason,
                {
                    requestedHealing:
                        effect.requestedHealing,
                    actualHealing:
                        effect.actualHealing,
                    confusionRequested:
                        effect.confusionRequested,
                    confusionAlreadyActive:
                        effect.confusionRequested &&
                        state.confused,
                    confusionBlocked:
                        effect.confusionRequested &&
                        !state.confused &&
                        input.confusionResolution ===
                            "blocked"
                }
            )]
        );
    }

    if (Object.hasOwn(STATUS_BERRIES, berry)) {
        const next = consumedState();

        next.status = effect.afterStatus;
        next.confused = effect.afterConfused;

        if (effect.toxicCounterResetRequired) {
            next.toxicCounter = 0;
        }

        if (effect.sleepStateResetRequired) {
            next.sleepState = null;
        }

        if (effect.confusionCureRequested) {
            next.confusionState = null;
        }

        return evaluated(
            "status_berry_transition",
            category,
            eligibility,
            [makeOutcome(
                next,
                1,
                true,
                effect.reason,
                {
                    statusCured:
                        effect.statusCureRequested,
                    confusionCured:
                        effect.confusionCureRequested
                }
            )]
        );
    }

    const outcomes = effect.outcomes.map(branch => {
        const next = consumedState();

        next.boosts = {...branch.afterBoosts};
        next.focusEnergy = branch.afterFocusEnergy;

        return makeOutcome(
            next,
            branch.probability,
            true,
            branch.reason,
            {
                selectedStat: branch.selectedStat,
                requestedBoost: branch.requestedBoost,
                actualBoost: branch.actualBoost,
                criticalRatioBonus:
                    branch.criticalRatioBonus,
                effectChanged: branch.effectChanged
            }
        );
    });

    return evaluated(
        "stat_berry_transition",
        category,
        eligibility,
        outcomes
    );
}

module.exports = {
    SUPPORTED,
    evaluateBerryConsumption
};
