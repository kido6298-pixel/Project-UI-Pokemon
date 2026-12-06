"use strict";

const {
    STATUS_BERRIES,
    evaluateBerryEligibility
} = require("./gen4_berry_eligibility");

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

const VALID_STATUSES = Object.freeze([
    "", "brn", "psn", "tox", "par", "slp", "frz"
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
        beforeStatus: null,
        afterStatus: null,
        beforeConfused: null,
        afterConfused: null,
        statusCureRequested: null,
        confusionCureRequested: null,
        toxicCounterResetRequired: null,
        sleepStateResetRequired: null,
        itemConsumptionRequired: null,
        eligibility: null,
        ...extra,
        diagnosticOnly: true,
        statusRecoveryEffectCalculated:
            status === "evaluated",
        effectApplied: false,
        itemConsumed: false,
        stateMutationApplied: false,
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

function noEffect(reason, context) {
    return result("evaluated", reason, {
        ...context,
        afterStatus: context.beforeStatus,
        afterConfused: context.beforeConfused,
        statusCureRequested: false,
        confusionCureRequested: false,
        toxicCounterResetRequired: false,
        sleepStateResetRequired: false,
        itemConsumptionRequired: false
    });
}

function calculateStatusBerryEffect(input) {
    if (!isObject(input)) {
        return held("invalid_input");
    }

    const allowed = new Set([
        ...ELIGIBILITY_KEYS,
        "externalConsumptionBlocked"
    ]);

    if (Object.keys(input).some(
        key => !allowed.has(key)
    )) {
        return held("unsupported_input_field");
    }

    const berry = id(input.item);

    if (!Object.hasOwn(STATUS_BERRIES, berry)) {
        return held("unsupported_status_berry", {
            berry
        });
    }

    if (
        typeof input.status !== "string" ||
        !VALID_STATUSES.includes(input.status)
    ) {
        return held("unknown_major_status", {
            berry
        });
    }

    if (typeof input.confused !== "boolean") {
        return held("unknown_confusion_state", {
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
        eligibility,
        beforeStatus: input.status,
        beforeConfused: input.confused
    };

    if (eligibility.status !== "evaluated") {
        return held("eligibility_held", context);
    }

    if (!eligibility.eligible) {
        return noEffect("not_eligible", context);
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
        return noEffect("consumption_blocked", context);
    }

    // Eligibility has already established that the
    // corresponding berry can activate.
    // Lum cures both major status and confusion.
    // Persim cures confusion only.
    // Other supported berries cure major status only.

    const statusCureRequested =
        berry !== "persimberry" &&
        input.status !== "";

    const confusionCureRequested =
        (berry === "lumberry" ||
         berry === "persimberry") &&
        input.confused;

    if (
        !statusCureRequested &&
        !confusionCureRequested
    ) {
        return held(
            "eligible_without_supported_cure",
            context
        );
    }

    return result(
        "evaluated",
        "status_recovery_effect_calculated",
        {
            ...context,
            afterStatus: statusCureRequested
                ? ""
                : input.status,
            afterConfused: confusionCureRequested
                ? false
                : input.confused,
            statusCureRequested,
            confusionCureRequested,
            toxicCounterResetRequired:
                statusCureRequested &&
                input.status === "tox",
            sleepStateResetRequired:
                statusCureRequested &&
                input.status === "slp",
            itemConsumptionRequired: true
        }
    );
}

module.exports = {
    calculateStatusBerryEffect
};
