"use strict";

const {
    predictAttackTurn
} = require("./attack_prediction_fast");

const {
    isSimpleAttack
} = require("./move_candidates");

const {
    createComponents,
    evaluateOutcomeDistribution,
    DEFAULT_WEIGHTS
} = require("./strategic_action_score");

const {Dex} = require("pokemon-showdown");

const dex = Dex.mod("gen4");

const ROUNDING_EPSILON = 1e-12;
const SUM_EPSILON = 1e-9;

function normalizeProbability(value, label) {
    if (
        !Number.isFinite(value) ||
        value < -ROUNDING_EPSILON ||
        value > 1 + ROUNDING_EPSILON
    ) {
        throw new Error(
            "Invalid probability: " + label +
            " = " + value
        );
    }

    return Math.max(0, Math.min(1, value));
}

function normalizeDistribution(entries, limit) {
    if (
        !Array.isArray(entries) ||
        entries.length === 0 ||
        entries.length > limit
    ) {
        throw new Error("Invalid distribution");
    }

    let rawSum = 0;
    let correctedSum = 0;
    let corrections = 0;

    const corrected = entries.map(entry => {
        const raw = entry.probability;

        const probability = normalizeProbability(
            raw,
            "distribution"
        );

        rawSum += raw;
        correctedSum += probability;

        if (probability !== raw) {
            corrections++;
        }

        return {
            ...entry,
            probability
        };
    });

    if (
        Math.abs(rawSum - 1) > SUM_EPSILON ||
        Math.abs(correctedSum - 1) > SUM_EPSILON ||
        correctedSum <= 0
    ) {
        throw new Error(
            "Invalid probability sum: " + rawSum
        );
    }

    const normalized = corrected.map(entry => ({
        ...entry,
        probability:normalizeProbability(
            entry.probability / correctedSum,
            "normalized"
        )
    }));

    return {
        entries:normalized,
        rawSum,
        corrections
    };
}

function assertHP(current, max, label) {
    if (
        !Number.isSafeInteger(current) ||
        !Number.isSafeInteger(max) ||
        current <= 0 ||
        current > max ||
        max > 714
    ) {
        throw new Error("Invalid HP: " + label);
    }
}

function validateMove(name) {
    const move = dex.moves.get(name);

    if (!isSimpleAttack(move)) {
        throw new Error(
            "Unsupported simple attack: " + name
        );
    }

    return move.name;
}

function bounded(value, min, max) {
    if (
        !Number.isFinite(value) ||
        value < min - SUM_EPSILON ||
        value > max + SUM_EPSILON
    ) {
        throw new Error("Invalid bounded value: " + value);
    }

    return Math.max(min, Math.min(max, value));
}

function scoreAttackPrediction(
    prediction,
    weights = DEFAULT_WEIGHTS
) {
    if (!prediction || typeof prediction !== "object") {
        throw new Error("Invalid attack prediction");
    }

    const own = prediction.incoming;
    const enemy = prediction.outgoing;

    if (!own || !enemy) {
        throw new Error("Missing damage information");
    }

    assertHP(own.currentHP, own.maxHP, "own");
    assertHP(enemy.currentHP, enemy.maxHP, "enemy");

    const normalized = normalizeDistribution(
        prediction.outcomes,
        4096
    );

    let expectedOwnHP = 0;
    let expectedEnemyHP = 0;
    let ownKOChance = 0;
    let enemyKOChance = 0;
    let probabilitySum = 0;

    const outcomes = normalized.entries.map(outcome => {
        const {
            ownHP,
            enemyHP,
            probability
        } = outcome;

        if (
            !Number.isSafeInteger(ownHP) ||
            !Number.isSafeInteger(enemyHP) ||
            ownHP < 0 ||
            enemyHP < 0 ||
            ownHP > own.currentHP ||
            enemyHP > enemy.currentHP
        ) {
            throw new Error("Invalid outcome HP");
        }

        probabilitySum += probability;

        expectedOwnHP += ownHP * probability;
        expectedEnemyHP += enemyHP * probability;

        ownKOChance +=
            Number(ownHP === 0) * probability;

        enemyKOChance +=
            Number(enemyHP === 0) * probability;

        return {
            probability,

            components:createComponents({
                damage:
                    (enemy.currentHP - enemyHP) /
                    enemy.maxHP,

                survival:
                    (ownHP - own.currentHP) /
                    own.maxHP,

                knockout:
                    Number(enemyHP === 0) -
                    Number(ownHP === 0)
            })
        };
    });

    const scored = evaluateOutcomeDistribution(
        outcomes,
        weights
    );

    expectedOwnHP = bounded(
        expectedOwnHP / probabilitySum,
        0,
        own.currentHP
    );

    expectedEnemyHP = bounded(
        expectedEnemyHP / probabilitySum,
        0,
        enemy.currentHP
    );

    ownKOChance = normalizeProbability(
        ownKOChance / probabilitySum,
        "ownKOChance"
    );

    enemyKOChance = normalizeProbability(
        enemyKOChance / probabilitySum,
        "enemyKOChance"
    );

    return {
        ...scored,

        expectedOwnHP,
        expectedEnemyHP,

        expectedOwnHPLoss:
            own.currentHP - expectedOwnHP,

        expectedEnemyHPLoss:
            enemy.currentHP - expectedEnemyHP,

        ownKOChance,
        enemyKOChance,

        probabilitySum,

        rawProbabilitySum:
            normalized.rawSum,

        probabilityCorrections:
            normalized.corrections,

        outcomes,

        diagnosticOnly:true,
        executionAuthorized:false,
        formalEvidenceAuthorized:false
    };
}

function evaluateSimpleAttack({
    own,
    enemy,
    ownMove,
    enemyMove,
    attackField = {},
    defenseField = {},
    trickRoom = false,
    calculations,
    weights = DEFAULT_WEIGHTS
}) {
    const attack = validateMove(ownMove);
    const counter = validateMove(enemyMove);

    const prediction = predictAttackTurn({
        own,
        enemy,
        ownMove:attack,
        enemyMove:counter,
        attackField,
        defenseField,
        trickRoom,
        calculations
    });

    return {
        ownMove:attack,
        enemyMove:counter,

        firstChance:normalizeProbability(
            prediction.order.firstChance,
            "firstChance"
        ),

        ...scoreAttackPrediction(
            prediction,
            weights
        )
    };
}

function evaluateAttackScenarios({
    own,
    ownMove,
    scenarios,
    weights = DEFAULT_WEIGHTS
}) {
    validateMove(ownMove);

    const normalized = normalizeDistribution(
        scenarios,
        64
    );

    const results = normalized.entries.map(
        scenario => ({
            probability:scenario.probability,

            result:evaluateSimpleAttack({
                ...scenario,
                own,
                ownMove,
                weights
            })
        })
    );

    const scored = evaluateOutcomeDistribution(
        results.map(entry => ({
            probability:entry.probability,
            components:entry.result.components
        })),
        weights
    );

    const sum = results.reduce(
        (total,entry) => total + entry.probability,
        0
    );

    function expected(key) {
        return results.reduce(
            (total,entry) =>
                total +
                entry.probability *
                entry.result[key],
            0
        ) / sum;
    }

    return {
        ...scored,

        scenarioCount:results.length,

        expectedOwnHPLoss:
            expected("expectedOwnHPLoss"),

        expectedEnemyHPLoss:
            expected("expectedEnemyHPLoss"),

        ownKOChance:normalizeProbability(
            expected("ownKOChance"),
            "scenario ownKOChance"
        ),

        enemyKOChance:normalizeProbability(
            expected("enemyKOChance"),
            "scenario enemyKOChance"
        ),

        firstChance:normalizeProbability(
            expected("firstChance"),
            "scenario firstChance"
        ),

        scenarios:results,

        diagnosticOnly:true,
        executionAuthorized:false,
        formalEvidenceAuthorized:false
    };
}

module.exports = Object.freeze({
    scoreAttackPrediction,
    evaluateSimpleAttack,
    evaluateAttackScenarios
});
