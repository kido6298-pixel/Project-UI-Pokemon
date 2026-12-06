"use strict";

const {Dex} = require("pokemon-showdown");

const {
    RECOVERY_BERRIES,
    evaluateBerryEligibility
} = require("./gen4_berry_eligibility");

const dex = Dex.mod("gen4");

const FLAVOR_MINUS_STATS = Object.freeze({
    figyberry: "atk",
    wikiberry: "spa",
    magoberry: "spe",
    aguavberry: "spd",
    iapapaberry: "def"
});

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
        beforeHP: null,
        afterHP: null,
        requestedHealing: null,
        actualHealing: null,
        confusionRequested: null,
        confusionApplied: false,
        itemConsumptionRequired: null,
        eligibility: null,
        ...extra,
        diagnosticOnly: true,
        recoveryEffectCalculated: status === "evaluated",
        effectApplied: false,
        itemConsumed: false,
        confusionResolved: false,
        probabilityCalculated: false,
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

function validBaseHP(value) {
    return Number.isInteger(value) &&
        value >= 1 &&
        value <= 714;
}

function calculateRecoveryBerryEffect(input) {
    if (!isObject(input)) {
        return held("invalid_input");
    }

    const allowed = new Set([
        ...ELIGIBILITY_KEYS,
        "baseMaxHP",
        "nature",
        "externalConsumptionBlocked"
    ]);

    if (Object.keys(input).some(key => !allowed.has(key))) {
        return held("unsupported_input_field");
    }

    const eligibilityInput = {};

    for (const key of ELIGIBILITY_KEYS) {
        if (Object.hasOwn(input, key)) {
            eligibilityInput[key] = input[key];
        }
    }

    const eligibility =
        evaluateBerryEligibility(eligibilityInput);

    const berry = id(input.item);

    const context = {
        berry,
        eligibility,
        eligible: eligibility.eligible,
        beforeHP: input.currentHP ?? null
    };

    if (eligibility.status !== "evaluated") {
        return held("eligibility_held", context);
    }

    if (!RECOVERY_BERRIES.includes(berry)) {
        return held("unsupported_recovery_berry", context);
    }

    if (!eligibility.eligible) {
        return result("evaluated", "not_eligible", {
            ...context,
            afterHP: input.currentHP,
            requestedHealing: 0,
            actualHealing: 0,
            confusionRequested: false,
            itemConsumptionRequired: false
        });
    }

    if (
        typeof input.externalConsumptionBlocked !== "boolean"
    ) {
        return held(
            "unknown_external_consumption_state",
            context
        );
    }

    if (input.externalConsumptionBlocked) {
        return result("evaluated", "consumption_blocked", {
            ...context,
            afterHP: input.currentHP,
            requestedHealing: 0,
            actualHealing: 0,
            confusionRequested: false,
            itemConsumptionRequired: false
        });
    }

    if (!validBaseHP(input.baseMaxHP)) {
        return held("invalid_base_max_hp", context);
    }

    let requestedHealing;
    let confusionRequested = false;

    if (berry === "oranberry") {
        requestedHealing = 10;
    } else if (berry === "sitrusberry") {
        requestedHealing = Math.max(
            1,
            Math.floor(input.baseMaxHP / 4)
        );
    } else {
        requestedHealing = Math.max(
            1,
            Math.floor(input.baseMaxHP / 8)
        );

        const natureID = id(input.nature);

        if (!natureID) {
            return held("unknown_nature", context);
        }

        const nature = dex.natures.get(natureID);

        if (!nature.exists) {
            return held("unknown_nature", context);
        }

        confusionRequested =
            nature.minus === FLAVOR_MINUS_STATS[berry];
    }

    const afterHP = Math.min(
        input.maxHP,
        input.currentHP + requestedHealing
    );

    return result("evaluated", "recovery_effect_calculated", {
        ...context,
        afterHP,
        requestedHealing,
        actualHealing: afterHP - input.currentHP,
        confusionRequested,
        itemConsumptionRequired: true
    });
}

module.exports = {
    FLAVOR_MINUS_STATS,
    calculateRecoveryBerryEffect
};
