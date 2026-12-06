"use strict";

const {
    resolveAttackResidual
} = require("./attack_residual_resolution");

const RULES = Object.freeze([
    "showdown_gen4",
    "battle_revolution_unverified"
]);

const FLAGS = Object.freeze({
    diagnosticOnly:true,
    executionAuthorized:false,
    formalEvidenceAuthorized:false,
    productionSelectionAuthorized:false,
    turnOutcomeCalculated:false,
    residualCalculated:false,
    replacementExecuted:false
});

function validateHP(value, name) {
    if (
        !Number.isSafeInteger(value) ||
        value < 0 ||
        value > 714
    ) {
        throw new Error("Invalid HP: " + name);
    }
}

function validateBench(value, name) {
    if (value === null) return;

    if (
        !Number.isSafeInteger(value) ||
        value < 0 ||
        value > 2
    ) {
        throw new Error(
            "Invalid living reserve count: " + name
        );
    }
}

function validateKeys(value, allowed, name) {
    if (
        !value ||
        typeof value !== "object" ||
        Array.isArray(value)
    ) {
        throw new Error("Invalid object: " + name);
    }

    for (const key of Object.keys(value)) {
        if (!allowed.includes(key)) {
            throw new Error(
                "Unsupported field: " + name + "." + key
            );
        }
    }
}

function held(reason, rule) {
    return {
        ...FLAGS,
        status:"held",
        reason,
        rule,
        classification:"unknown",
        terminal:null,
        ownRemaining:null,
        enemyRemaining:null,
        ownReplacementRequired:null,
        enemyReplacementRequired:null,
        residualRequired:null,
        terminalAssessmentCalculated:false,
        battleResultCalculated:false,
        score:null
    };
}

function resolveTerminalAfterExchange(input) {
    validateKeys(input,[
        "ownHP",
        "enemyHP",
        "ownBench",
        "enemyBench",
        "rule"
    ],"terminal");

    const {
        ownHP,
        enemyHP,
        ownBench,
        enemyBench,
        rule
    } = input;

    validateHP(ownHP,"own");
    validateHP(enemyHP,"enemy");

    validateBench(ownBench,"own");
    validateBench(enemyBench,"enemy");

    if (!RULES.includes(rule)) {
        throw new Error("Explicit supported rule required");
    }

    if (ownBench === null || enemyBench === null) {
        return held(
            "living_reserve_count_unknown",
            rule
        );
    }

    const ownRemaining =
        ownBench + Number(ownHP > 0);

    const enemyRemaining =
        enemyBench + Number(enemyHP > 0);

    if (
        ownRemaining === 0 &&
        enemyRemaining === 0 &&
        rule === "battle_revolution_unverified"
    ) {
        return {
            ...held(
                "double_final_faint_rule_unverified",
                rule
            ),
            ownRemaining,
            enemyRemaining
        };
    }

    // Reuse the existing terminal classifier.
    // Empty status deliberately disables residual damage.
    const result = resolveAttackResidual({
        own:{
            currentHP:ownHP,
            maxHP:Math.max(1,ownHP),
            status:"",
            ability:""
        },
        enemy:{
            currentHP:enemyHP,
            maxHP:Math.max(1,enemyHP),
            status:"",
            ability:""
        },
        ownBench,
        enemyBench
    });

    if (
        result.ownHP !== ownHP ||
        result.enemyHP !== enemyHP
    ) {
        throw new Error(
            "Terminal-only evaluation changed HP"
        );
    }

    const classification = result.classification;

    if (
        !["ongoing","win","loss","draw"]
            .includes(classification)
    ) {
        return held(
            "existing_terminal_classifier_unresolved",
            rule
        );
    }

    const terminal = classification !== "ongoing";

    return {
        ...FLAGS,
        status:"evaluated",
        rule,
        ruleVerification:
            rule === "showdown_gen4"
                ? "showdown_reference"
                : "provisional_non_double_final",
        classification,
        terminal,
        ownHP,
        enemyHP,
        ownRemaining,
        enemyRemaining,

        // These indicate pending replacement candidates,
        // not permission to switch before residuals.
        ownReplacementRequired:
            !terminal && ownHP === 0 && ownBench > 0,

        enemyReplacementRequired:
            !terminal && enemyHP === 0 && enemyBench > 0,

        replacementTiming:
            terminal
                ? "not_applicable"
                : "after_residual_and_terminal_recheck",

        residualRequired:!terminal,
        terminalAssessmentCalculated:true,

        // Only a reference-rule terminal result is
        // calculated here. No production authorization.
        battleResultCalculated:
            terminal && rule === "showdown_gen4",

        score:null
    };
}

function evaluateExchangeTerminal(input) {
    validateKeys(input,[
        "exchange",
        "ownBench",
        "enemyBench",
        "rule"
    ],"exchangeTerminal");

    const {
        exchange,
        ownBench,
        enemyBench,
        rule
    } = input;

    validateBench(ownBench,"own");
    validateBench(enemyBench,"enemy");

    if (!RULES.includes(rule)) {
        throw new Error("Explicit supported rule required");
    }

    if (
        !exchange ||
        typeof exchange !== "object" ||
        Array.isArray(exchange)
    ) {
        throw new Error("Invalid exchange");
    }

    function holdExchange(reason) {
        return {
            ...held(reason,rule),
            outcomes:[],
            probabilities:null,
            probabilitySum:null,
            exchangeTerminalCalculated:false
        };
    }

    if (
        exchange.status !== "evaluated" ||
        exchange.attackExchangeCalculated !== true
    ) {
        return holdExchange(
            "attack_exchange_unresolved"
        );
    }

    if (
        exchange.diagnosticOnly !== true ||
        exchange.executionAuthorized !== false ||
        exchange.productionSelectionAuthorized !== false ||
        exchange.formalEvidenceAuthorized !== false
    ) {
        throw new Error(
            "Invalid diagnostic exchange authorization"
        );
    }

    if (
        !Array.isArray(exchange.outcomes) ||
        exchange.outcomes.length === 0 ||
        exchange.outcomes.length > 100000
    ) {
        throw new Error("Invalid exchange outcomes");
    }

    let probabilitySum = 0;

    // Validate every branch before evaluating any branch.
    for (const outcome of exchange.outcomes) {
        if (
            !outcome ||
            typeof outcome !== "object"
        ) {
            throw new Error("Invalid exchange outcome");
        }

        validateHP(outcome.ownHP,"own");
        validateHP(outcome.enemyHP,"enemy");

        if (
            !Number.isFinite(outcome.probability) ||
            outcome.probability <= 0 ||
            outcome.probability > 1
        ) {
            throw new Error(
                "Invalid outcome probability"
            );
        }

        probabilitySum += outcome.probability;
    }

    if (Math.abs(probabilitySum - 1) > 1e-9) {
        throw new Error(
            "Exchange probability sum mismatch"
        );
    }

    const probabilities = {
        win:0,
        loss:0,
        draw:0,
        ongoing:0,
        unknown:0
    };

    const outcomes = [];

    for (const outcome of exchange.outcomes) {
        const assessment = resolveTerminalAfterExchange({
            ownHP:outcome.ownHP,
            enemyHP:outcome.enemyHP,
            ownBench,
            enemyBench,
            rule
        });

        probabilities[assessment.classification] +=
            outcome.probability;

        outcomes.push({
            ...structuredClone(outcome),
            terminalAssessment:assessment
        });
    }

    const hasUnknown = probabilities.unknown > 0;

    return {
        ...FLAGS,
        status:hasUnknown ? "held" : "evaluated",
        reason:hasUnknown
            ? "one_or_more_terminal_branches_unresolved"
            : null,
        rule,
        outcomes,
        probabilities,
        probabilitySum,
        exchangeTerminalCalculated:!hasUnknown,

        // Residuals and replacement remain unresolved.
        battleResultCalculated:
            rule === "showdown_gen4" &&
            !hasUnknown &&
            probabilities.ongoing === 0,

        score:null
    };
}

module.exports = Object.freeze({
    RULES,
    resolveTerminalAfterExchange,
    evaluateExchangeTerminal
});
