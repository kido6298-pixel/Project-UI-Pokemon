"use strict";

const {Dex} = require("pokemon-showdown");

const dex = Dex.mod("gen4");

const RECOVERY_BERRIES = Object.freeze([
    "oranberry",
    "sitrusberry",
    "figyberry",
    "wikiberry",
    "magoberry",
    "aguavberry",
    "iapapaberry"
]);

const STATUS_BERRIES = Object.freeze({
    chestoberry: "slp",
    cheriberry: "par",
    pechaberry: "poison",
    rawstberry: "brn",
    aspearberry: "frz",
    persimberry: "confusion",
    lumberry: "any"
});

const STAT_BERRIES = Object.freeze({
    liechiberry: "atk",
    ganlonberry: "def",
    salacberry: "spe",
    petayaberry: "spa",
    apicotberry: "spd"
});

const SUPPORTED_BERRIES = Object.freeze([
    ...RECOVERY_BERRIES,
    ...Object.keys(STATUS_BERRIES),
    ...Object.keys(STAT_BERRIES),
    "lansatberry",
    "starfberry"
]);

const SPECIAL_TRIGGER_BERRIES = Object.freeze([
    "micleberry",
    "custapberry",
    "enigmaberry",
    "jabocaberry",
    "rowapberry"
]);

const VALID_STATUSES = new Set([
    "", "brn", "psn", "tox", "par", "slp", "frz"
]);

const VALID_BOUNDARIES = new Set([
    "update",
    "after_set_status"
]);

function id(value) {
    return typeof value === "string"
        ? value.toLowerCase().replace(/[^a-z0-9]/g, "")
        : null;
}

function isObject(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function result(status, eligible, reason, extra = {}) {
    return {
        status,
        eligible,
        reason,
        berry: null,
        category: null,
        triggerBoundary: null,
        threshold: null,
        targetStat: null,
        ...extra,
        diagnosticOnly: true,
        eligibilityCalculated: status === "evaluated",
        effectApplied: false,
        itemConsumed: false,
        probabilityCalculated: false,
        executionAuthorized: false,
        formalEvidenceAuthorized: false,
        productionSelectionAuthorized: false
    };
}

function held(reason, extra = {}) {
    return result("held", null, reason, extra);
}

function evaluated(eligible, reason, extra = {}) {
    return result("evaluated", eligible, reason, extra);
}

function validHP(currentHP, maxHP) {
    return Number.isInteger(currentHP) &&
        Number.isInteger(maxHP) &&
        maxHP >= 1 &&
        maxHP <= 714 &&
        currentHP >= 0 &&
        currentHP <= maxHP;
}

function knownAbility(value) {
    const ability = dex.abilities.get(value);

    return ability.exists &&
        ability.gen >= 1 &&
        ability.gen <= 4;
}

/*
 * Explicit normalized input contract.
 *
 * Effective state must be supplied by the caller.
 * Missing suppression or ability state is not guessed.
 *
 * This module does not discover when an Update occurs.
 * It evaluates a boundary explicitly supplied by the caller.
 */
function evaluateBerryEligibility(input) {
    if (!isObject(input)) {
        return held("invalid_input");
    }

    const allowedKeys = new Set([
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

    if (Object.keys(input).some(
        key => !allowedKeys.has(key)
    )) {
        return held("unsupported_input_field");
    }

    const {
        currentHP,
        maxHP,
        abilitySuppressed,
        itemSuppressed,
        embargo,
        gluttonyActive,
        confused,
        boundary
    } = input;

    if (!validHP(currentHP, maxHP)) {
        return held("invalid_hp");
    }

    if (!VALID_BOUNDARIES.has(boundary)) {
        return held("unknown_trigger_boundary");
    }

    const berry = id(input.item);

    if (berry === null) {
        return held("unknown_item");
    }

    const context = {
        berry,
        triggerBoundary: boundary
    };

    if (currentHP === 0) {
        return evaluated(
            false,
            "target_fainted",
            context
        );
    }

    if (berry === "") {
        if (input.item.trim() !== "") {
            return held("invalid_item", context);
        }

        return evaluated(false, "no_item", context);
    }

    const item = dex.items.get(berry);

    if (!item.exists || item.gen > 4 || item.gen < 1) {
        return held(
            "unknown_or_non_gen4_item",
            context
        );
    }

    if (!item.isBerry) {
        return evaluated(
            false,
            "not_a_berry",
            context
        );
    }

    if (!SUPPORTED_BERRIES.includes(berry)) {
        return held(
            SPECIAL_TRIGGER_BERRIES.includes(berry)
                ? "special_trigger_unsupported"
                : "berry_effect_unsupported",
            context
        );
    }

    if (
        boundary === "after_set_status" &&
        berry !== "lumberry"
    ) {
        return evaluated(
            false,
            "different_trigger_boundary",
            context
        );
    }

    const ability = id(input.ability);

    if (!ability || !knownAbility(ability)) {
        return held(
            "unknown_or_non_gen4_ability",
            context
        );
    }

    if (
        typeof abilitySuppressed !== "boolean" ||
        typeof itemSuppressed !== "boolean" ||
        typeof embargo !== "boolean"
    ) {
        return held(
            "unknown_suppression_state",
            context
        );
    }

    const effectiveAbility =
        abilitySuppressed ? "" : ability;

    if (
        itemSuppressed ||
        embargo ||
        effectiveAbility === "klutz"
    ) {
        return evaluated(
            false,
            "item_activation_suppressed",
            context
        );
    }

    if (RECOVERY_BERRIES.includes(berry)) {
        return evaluated(
            currentHP * 2 <= maxHP,
            currentHP * 2 <= maxHP
                ? "hp_threshold_met"
                : "hp_threshold_not_met",
            {
                ...context,
                category: "hp_recovery",
                threshold: {
                    numerator: 1,
                    denominator: 2
                }
            }
        );
    }

    if (Object.hasOwn(STATUS_BERRIES, berry)) {
        const target = STATUS_BERRIES[berry];

        const status = id(input.status);

        if (
            status === null ||
            !VALID_STATUSES.has(status)
        ) {
            return held(
                "unknown_status",
                context
            );
        }

        if (
            ["any", "confusion"].includes(target) &&
            typeof confused !== "boolean"
        ) {
            return held(
                "unknown_confusion_state",
                context
            );
        }

        /*
         * The immediate Lum callback requires an actual
         * status application, not merely confusion.
         */
        if (
            boundary === "after_set_status" &&
            status === ""
        ) {
            return evaluated(
                false,
                "no_applied_major_status",
                context
            );
        }

        let eligible;

        if (target === "any") {
            eligible = status !== "" || confused;
        } else if (target === "confusion") {
            eligible = confused;
        } else if (target === "poison") {
            eligible = status === "psn" ||
                status === "tox";
        } else {
            eligible = status === target;
        }

        return evaluated(
            eligible,
            eligible
                ? "matching_status"
                : "no_matching_status",
            {
                ...context,
                category: "status_recovery"
            }
        );
    }

    let denominator = 4;

    if (effectiveAbility === "gluttony") {
        if (typeof gluttonyActive !== "boolean") {
            return held(
                "unknown_gluttony_activation_state",
                context
            );
        }

        if (gluttonyActive) {
            denominator = 2;
        }
    }

    const eligible =
        currentHP * denominator <= maxHP;

    const category =
        berry === "lansatberry"
            ? "critical_rate"
            : berry === "starfberry"
                ? "random_stat_boost"
                : "stat_boost";

    return evaluated(
        eligible,
        eligible
            ? "hp_threshold_met"
            : "hp_threshold_not_met",
        {
            ...context,
            category,
            targetStat: STAT_BERRIES[berry] ?? null,
            threshold: {
                numerator: 1,
                denominator
            }
        }
    );
}

module.exports = {
    RECOVERY_BERRIES,
    STATUS_BERRIES,
    STAT_BERRIES,
    SUPPORTED_BERRIES,
    SPECIAL_TRIGGER_BERRIES,
    evaluateBerryEligibility
};
