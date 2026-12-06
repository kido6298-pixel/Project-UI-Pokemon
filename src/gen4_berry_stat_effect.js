"use strict";

const {
    STAT_BERRIES,
    evaluateBerryEligibility
} = require("./gen4_berry_eligibility");

const STATS = Object.freeze([
    "atk", "def", "spa", "spd", "spe"
]);

const ALL_STATS = Object.freeze([
    ...STATS, "accuracy", "evasion"
]);

const ELIGIBILITY_KEYS = Object.freeze([
    "currentHP",
    "maxHP",
    "item",
    "ability",
    "abilitySuppressed",
    "itemSuppressed",
    "embargo",
    "gluttonyActive",
    "status",
    "confused",
    "boundary"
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

function result(status, reason, extra = {}) {
    return {
        status,
        reason,
        berry: null,
        eligible: null,
        eligibility: null,
        itemConsumptionRequired: null,
        eligibleStats: [],
        outcomes: [],
        probabilitySum: null,
        ...extra,
        diagnosticOnly: true,
        statEffectCalculated: status === "evaluated",
        probabilityCalculated: status === "evaluated",
        probabilityModel: "uniform_eligible_stat_selection",
        storedBoostStagesOnly: true,
        effectiveStatCalculated: false,
        criticalHitChanceCalculated: false,
        effectApplied: false,
        itemConsumed: false,
        stateMutationApplied: false,
        executionAuthorized: false,
        formalEvidenceAuthorized: false,
        productionSelectionAuthorized: false,
        turnOutcomeCalculated: false,
        battleResultCalculated: false
    };
}

function held(reason, extra = {}) {
    return result("held", reason, extra);
}

function validBoosts(boosts) {
    return isObject(boosts) &&
        Object.keys(boosts).length === ALL_STATS.length &&
        ALL_STATS.every(stat =>
            Object.hasOwn(boosts, stat) &&
            Number.isInteger(boosts[stat]) &&
            boosts[stat] >= -6 &&
            boosts[stat] <= 6
        );
}

function calculateStatBerryEffect(input) {
    if (!isObject(input)) {
        return held("invalid_input");
    }

    const allowed = new Set([
        ...ELIGIBILITY_KEYS,
        "boosts",
        "focusEnergy",
        "externalConsumptionBlocked",
        "externalBoostInteraction"
    ]);

    if (Object.keys(input).some(
        key => !allowed.has(key)
    )) {
        return held("unsupported_input_field");
    }

    const berry = id(input.item);

    if (
        !Object.hasOwn(STAT_BERRIES, berry) &&
        berry !== "lansatberry" &&
        berry !== "starfberry"
    ) {
        return held("unsupported_stat_berry", {
            berry
        });
    }

    if (!validBoosts(input.boosts)) {
        return held("unknown_or_invalid_boosts", {
            berry
        });
    }

    if (typeof input.focusEnergy !== "boolean") {
        return held("unknown_focus_energy", {
            berry
        });
    }

    const eligibilityInput = {};

    for (const key of ELIGIBILITY_KEYS) {
        if (Object.hasOwn(input, key)) {
            eligibilityInput[key] = input[key];
        }
    }

    const eligibility =
        evaluateBerryEligibility(eligibilityInput);

    const context = {
        berry,
        eligible: eligibility.eligible,
        eligibility
    };

    if (eligibility.status !== "evaluated") {
        return held("eligibility_held", context);
    }

    function outcome({
        stat = null,
        amount = 0,
        probability = 1,
        focusEnergy = input.focusEnergy,
        reason
    }) {
        const boosts = {...input.boosts};

        if (stat !== null) {
            boosts[stat] = Math.min(
                6,
                boosts[stat] + amount
            );
        }

        const actualBoost = stat === null
            ? 0
            : boosts[stat] - input.boosts[stat];

        return {
            probability,
            reason,
            selectedStat: stat,
            requestedBoost: amount,
            actualBoost,
            beforeBoosts: {...input.boosts},
            afterBoosts: boosts,
            beforeFocusEnergy: input.focusEnergy,
            afterFocusEnergy: focusEnergy,
            focusEnergyAdded:
                !input.focusEnergy && focusEnergy,
            criticalRatioBonus:
                focusEnergy ? 2 : 0,
            effectChanged:
                actualBoost !== 0 ||
                focusEnergy !== input.focusEnergy
        };
    }

    function evaluated(
        reason,
        consumed,
        outcomes,
        eligibleStats = []
    ) {
        const probabilitySum = outcomes.reduce(
            (sum, branch) => sum + branch.probability,
            0
        );

        if (Math.abs(probabilitySum - 1) > 1e-12) {
            return held(
                "invalid_probability_sum",
                context
            );
        }

        return result("evaluated", reason, {
            ...context,
            itemConsumptionRequired: consumed,
            eligibleStats: [...eligibleStats],
            outcomes,
            probabilitySum
        });
    }

    if (!eligibility.eligible) {
        return evaluated(
            "not_eligible",
            false,
            [outcome({reason: "not_eligible"})]
        );
    }

    if (
        typeof input.externalConsumptionBlocked !==
        "boolean"
    ) {
        return held(
            "unknown_external_consumption_state",
            context
        );
    }

    if (input.externalConsumptionBlocked) {
        return evaluated(
            "consumption_blocked",
            false,
            [outcome({
                reason: "consumption_blocked"
            })]
        );
    }

    // Unknown external boost or volatile interactions
    // must not be silently ignored.

    if (input.externalBoostInteraction !== false) {
        return held(
            "unresolved_external_boost_interaction",
            context
        );
    }

    if (berry === "lansatberry") {
        return evaluated(
            "critical_rate_effect_calculated",
            true,
            [outcome({
                focusEnergy: true,
                reason: input.focusEnergy
                    ? "focus_energy_already_active"
                    : "focus_energy_added"
            })]
        );
    }

    if (berry === "starfberry") {
        const candidates = STATS.filter(
            stat => input.boosts[stat] < 6
        );

        if (candidates.length === 0) {
            return evaluated(
                "all_candidate_stats_maximum",
                true,
                [outcome({
                    reason: "consumed_without_effect"
                })]
            );
        }

        const probability = 1 / candidates.length;

        return evaluated(
            "random_stat_effect_calculated",
            true,
            candidates.map(stat => outcome({
                stat,
                amount: 2,
                probability,
                reason: "random_stat_selected"
            })),
            candidates
        );
    }

    const stat = STAT_BERRIES[berry];

    if (!STATS.includes(stat)) {
        return held(
            "invalid_stat_berry_mapping",
            context
        );
    }

    // Gen 4 Simple modifies effective stages,
    // not the stored stage increment.

    return evaluated(
        "stat_effect_calculated",
        true,
        [outcome({
            stat,
            amount: 1,
            reason: input.boosts[stat] === 6
                ? "consumed_at_maximum_stage"
                : "stat_boost_requested"
        })],
        input.boosts[stat] < 6 ? [stat] : []
    );
}

module.exports = {
    STATS,
    calculateStatBerryEffect
};
