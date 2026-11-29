"use strict";

const {
    validateInventory,
    applyEvaluation,
    summarizeInventory
} = require("./strategic_action_inventory");

const SCHEMA_VERSION = 1;

const SCORE_SCALE = "experimental_utility_v1";

const COMPONENTS = Object.freeze([
    "damage",
    "survival",
    "knockout",
    "status",
    "boost",
    "position",
    "future",
    "risk",
    "cost"
]);

// Provisional weights.
// Not calibrated against legacy search scores.
const DEFAULT_WEIGHTS = Object.freeze({
    damage: 1.0,
    survival: 1.0,
    knockout: 1.0,
    status: 0.6,
    boost: 0.6,
    position: 0.5,
    future: 0.85,
    risk: 0.5,
    cost: 1.0
});

function assertExactKeys(value, keys, label) {
    if (
        !value ||
        typeof value !== "object" ||
        Array.isArray(value)
    ) {
        throw new TypeError("Invalid " + label);
    }

    const actual = Object.keys(value).sort();
    const expected = [...keys].sort();

    if (
        actual.length !== expected.length ||
        actual.some((key, i) => key !== expected[i])
    ) {
        throw new Error("Invalid keys: " + label);
    }
}

function validateWeights(weights) {
    assertExactKeys(weights, COMPONENTS, "weights");

    for (const key of COMPONENTS) {
        const value = weights[key];

        if (
            !Number.isFinite(value) ||
            value < 0 ||
            value > 10
        ) {
            throw new RangeError("Invalid weight: " + key);
        }
    }

    return true;
}

function validateComponents(components) {
    assertExactKeys(
        components,
        COMPONENTS,
        "components"
    );

    for (const key of COMPONENTS) {
        const value = components[key];

        if (!Number.isFinite(value)) {
            throw new TypeError(
                "Nonfinite component: " + key
            );
        }

        const minimum =
            key === "risk" || key === "cost"
                ? 0
                : -1;

        if (value < minimum || value > 1) {
            throw new RangeError(
                "Component out of range: " + key
            );
        }
    }

    return true;
}

function createComponents(overrides = {}) {
    if (
        !overrides ||
        typeof overrides !== "object" ||
        Array.isArray(overrides)
    ) {
        throw new TypeError("Invalid component overrides");
    }

    const components = Object.fromEntries(
        COMPONENTS.map(key => [key, 0])
    );

    for (const key of Object.keys(overrides)) {
        if (!COMPONENTS.includes(key)) {
            throw new Error("Unknown component: " + key);
        }

        components[key] = overrides[key];
    }

    validateComponents(components);

    return components;
}

function calculateScore(
    components,
    weights = DEFAULT_WEIGHTS
) {
    validateComponents(components);
    validateWeights(weights);

    const contributions = {};
    let score = 0;

    for (const key of COMPONENTS) {
        const direction =
            key === "risk" || key === "cost"
                ? -1
                : 1;

        const contribution =
            direction * components[key] * weights[key];

        contributions[key] =
            contribution === 0 ? 0 : contribution;

        score += contribution;
    }

    if (!Number.isFinite(score)) {
        throw new Error("Nonfinite total score");
    }

    return {
        schemaVersion: SCHEMA_VERSION,
        scale: SCORE_SCALE,
        components: {...components},
        weights: {...weights},
        contributions,
        score: score === 0 ? 0 : score
    };
}

function evaluateOutcomeDistribution(
    outcomes,
    weights = DEFAULT_WEIGHTS
) {
    validateWeights(weights);

    if (
        !Array.isArray(outcomes) ||
        outcomes.length === 0 ||
        outcomes.length > 4096
    ) {
        throw new Error("Invalid outcome distribution");
    }

    const expected = createComponents();

    let probabilitySum = 0;

    for (const outcome of outcomes) {
        if (
            !outcome ||
            !Number.isFinite(outcome.probability) ||
            outcome.probability < 0 ||
            outcome.probability > 1
        ) {
            throw new Error("Invalid outcome probability");
        }

        validateComponents(outcome.components);

        probabilitySum += outcome.probability;

        for (const key of COMPONENTS) {
            expected[key] +=
                outcome.probability *
                outcome.components[key];
        }
    }

    if (Math.abs(probabilitySum - 1) > 1e-9) {
        throw new Error("Probability sum must equal one");
    }

    // Normalize small floating-point accumulation errors.
    for (const key of COMPONENTS) {
        expected[key] /= probabilitySum;

        const minimum =
            key === "risk" || key === "cost"
                ? 0
                : -1;

        expected[key] = Math.max(
            minimum,
            Math.min(1, expected[key])
        );
    }

    return {
        ...calculateScore(expected, weights),
        outcomeCount: outcomes.length
    };
}

async function evaluateActionInventory(
    inventory,
    evaluators,
    context = {},
    weights = DEFAULT_WEIGHTS
) {
    validateInventory(inventory);
    validateWeights(weights);

    if (
        !evaluators ||
        typeof evaluators !== "object" ||
        Array.isArray(evaluators)
    ) {
        throw new TypeError("Invalid evaluator registry");
    }

    if (
        inventory.entries.some(
            entry => entry.evaluationStatus !== "pending"
        )
    ) {
        throw new Error(
            "Inventory must contain only pending entries"
        );
    }

    let updated = structuredClone(inventory);

    const stableContext = structuredClone(context);
    const stableWeights = {...weights};
    const details = [];

    for (const entry of inventory.entries) {
        const evaluator = Object.hasOwn(
            evaluators,
            entry.category
        )
            ? evaluators[entry.category]
            : null;

        if (typeof evaluator !== "function") {
            updated = applyEvaluation(
                updated,
                entry.action,
                {
                    status: "unsupported",
                    reason: "no_registered_evaluator"
                }
            );

            continue;
        }

        try {
            const result = await evaluator(
                structuredClone(entry),
                structuredClone(stableContext)
            );

            if (
                result?.status === "unsupported"
            ) {
                updated = applyEvaluation(
                    updated,
                    entry.action,
                    {
                        status: "unsupported",
                        reason: result.reason
                    }
                );

                continue;
            }

            if (
                !result ||
                result.status !== "evaluated"
            ) {
                throw new Error(
                    "Invalid evaluator response"
                );
            }

            const score = evaluateOutcomeDistribution(
                result.outcomes,
                stableWeights
            );

            updated = applyEvaluation(
                updated,
                entry.action,
                {
                    status: "evaluated",
                    score: score.score,
                    evaluator:
                        SCORE_SCALE + ":" + entry.category
                }
            );

            details.push({
                action: entry.action,
                ...score
            });

        } catch (error) {
            updated = applyEvaluation(
                updated,
                entry.action,
                {
                    status: "failed",
                    reason:
                        error?.message ||
                        "unknown_evaluation_error"
                }
            );
        }
    }

    const summary = summarizeInventory(updated);

    const ranked = details
        .map(entry => ({
            action: entry.action,
            score: entry.score
        }))
        .sort((a, b) => {
            const difference = b.score - a.score;

            if (difference !== 0) {
                return difference;
            }

            return (
                inventory.legalActions.indexOf(a.action) -
                inventory.legalActions.indexOf(b.action)
            );
        });

    const complete = summary.allActionsEvaluated;

    return {
        schemaVersion: SCHEMA_VERSION,
        scale: SCORE_SCALE,
        inventory: updated,
        summary,
        details,
        ranked,
        classification: complete
            ? "complete_diagnostic_evaluation"
            : "incomplete_diagnostic_evaluation",
        diagnosticBestAction:
            complete ? ranked[0]?.action ?? null : null,
        executionAuthorized: false,
        formalEvidenceAuthorized: false,
        diagnosticOnly: true
    };
}

module.exports = Object.freeze({
    SCHEMA_VERSION,
    SCORE_SCALE,
    COMPONENTS,
    DEFAULT_WEIGHTS,
    createComponents,
    validateComponents,
    validateWeights,
    calculateScore,
    evaluateOutcomeDistribution,
    evaluateActionInventory
});
