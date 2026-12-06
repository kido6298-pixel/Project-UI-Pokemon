"use strict";

const {
    evaluateBerryConsumption
} = require("./gen4_berry_consumption");

const SIDES = ["own", "enemy"];

const PHASES = Object.freeze([
    "before_residual",
    "after_residual",
    "after_action"
]);

function exactKeys(value, keys) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        Object.keys(value).length === keys.length &&
        keys.every(key =>
            Object.prototype.hasOwnProperty.call(value, key)
        );
}

function flags() {
    return {
        diagnosticOnly: true,
        liveStateMutationApplied: false,
        executionAuthorized: false,
        formalEvidenceAuthorized: false,
        productionSelectionAuthorized: false,
        naturalTriggerTimingCalculated: false,
        residualCalculated: false,
        turnOutcomeCalculated: false,
        battleResultCalculated: false
    };
}

function held(reason, detail = null) {
    return {
        status: "held",
        reason,
        detail,
        outcomes: [],
        probabilitySum: null,
        updateBoundaryCalculated: false,
        ...flags()
    };
}

function classify(state, ownBench, enemyBench) {
    const ownDead = state.own.currentHP === 0;
    const enemyDead = state.enemy.currentHP === 0;

    if (
        (ownDead && ownBench === null) ||
        (enemyDead && enemyBench === null)
    ) {
        return "unknown";
    }

    const ownRemaining =
        !ownDead || ownBench > 0;

    const enemyRemaining =
        !enemyDead || enemyBench > 0;

    if (!ownRemaining && !enemyRemaining) {
        return "draw";
    }

    if (!ownRemaining) return "loss";
    if (!enemyRemaining) return "win";

    return "ongoing";
}

function validBench(value) {
    return value === null ||
        (
            Number.isSafeInteger(value) &&
            value >= 0 &&
            value <= 2
        );
}

function validSpeed(value) {
    return Number.isSafeInteger(value) &&
        value > 0;
}

function validHP(state) {
    return state &&
        Number.isSafeInteger(state.currentHP) &&
        Number.isSafeInteger(state.maxHP) &&
        state.maxHP >= 1 &&
        state.maxHP <= 714 &&
        state.currentHP >= 0 &&
        state.currentHP <= state.maxHP;
}

function getOrders(state, speeds) {
    const living = SIDES.filter(
        side => state[side].currentHP > 0
    );

    if (living.length < 2) {
        return [{
            order: living,
            probability: 1
        }];
    }

    if (
        !validSpeed(speeds.own) ||
        !validSpeed(speeds.enemy)
    ) {
        return null;
    }

    if (speeds.own > speeds.enemy) {
        return [{
            order: ["own", "enemy"],
            probability: 1
        }];
    }

    if (speeds.enemy > speeds.own) {
        return [{
            order: ["enemy", "own"],
            probability: 1
        }];
    }

    return [
        {
            order: ["own", "enemy"],
            probability: 0.5
        },
        {
            order: ["enemy", "own"],
            probability: 0.5
        }
    ];
}

function evaluateBerryUpdateBoundary(input) {
    if (!exactKeys(input, [
        "state",
        "phase",
        "boundaryConfirmed",
        "ownBench",
        "enemyBench",
        "speeds",
        "controls",
        "maxBranches"
    ])) {
        return held("invalid_input");
    }

    if (
        !PHASES.includes(input.phase) ||
        input.boundaryConfirmed !== true
    ) {
        return held("update_boundary_unconfirmed");
    }

    if (
        !exactKeys(input.state, SIDES) ||
        !validHP(input.state.own) ||
        !validHP(input.state.enemy)
    ) {
        return held("invalid_state");
    }

    if (
        !validBench(input.ownBench) ||
        !validBench(input.enemyBench)
    ) {
        return held("invalid_bench");
    }

    if (
        !exactKeys(input.speeds, SIDES) ||
        !exactKeys(input.controls, SIDES)
    ) {
        return held("invalid_controls");
    }

    for (const side of SIDES) {
        const control = input.controls[side];

        if (!exactKeys(control, [
            "externalConsumptionBlocked",
            "externalBoostInteraction"
        ])) {
            return held("invalid_side_control", side);
        }

        if (
            typeof control.externalConsumptionBlocked
                !== "boolean" ||
            typeof control.externalBoostInteraction
                !== "boolean"
        ) {
            return held("unresolved_side_control", side);
        }
    }

    if (
        !Number.isSafeInteger(input.maxBranches) ||
        input.maxBranches < 1 ||
        input.maxBranches > 100000
    ) {
        return held("invalid_branch_budget");
    }

    const initial = structuredClone(input.state);

    const classification = classify(
        initial,
        input.ownBench,
        input.enemyBench
    );

    if (classification === "unknown") {
        return held("remaining_party_unresolved");
    }

    const orders = classification === "ongoing"
        ? getOrders(initial, input.speeds)
        : [{order: [], probability: 1}];

    if (!orders) {
        return held("effective_speed_unresolved");
    }

    if (orders.length > input.maxBranches) {
        return held("branch_budget_exceeded");
    }

    let generatedBranches = orders.length;

    const outcomes = [];

    for (const sequence of orders) {
        let branches = [{
            state: structuredClone(initial),
            probability: sequence.probability,
            order: sequence.order.slice(),
            events: []
        }];

        for (const side of sequence.order) {
            const nextBranches = [];

            for (const branch of branches) {
                const control = input.controls[side];

                const result = evaluateBerryConsumption({
                    state: structuredClone(
                        branch.state[side]
                    ),
                    boundary: "update",
                    externalConsumptionBlocked:
                        control.externalConsumptionBlocked,
                    externalBoostInteraction:
                        control.externalBoostInteraction,
                    confusionResolution: "resolve"
                });

                if (result.status !== "evaluated") {
                    return held(
                        "berry_consumption_held",
                        {
                            side,
                            reason: result.reason
                        }
                    );
                }

                if (
                    !Array.isArray(result.outcomes) ||
                    result.outcomes.length === 0 ||
                    !Number.isFinite(result.probabilitySum) ||
                    Math.abs(result.probabilitySum - 1)
                        > 1e-12
                ) {
                    return held(
                        "invalid_consumption_distribution",
                        side
                    );
                }

                const actualSum = result.outcomes.reduce(
                    (sum, outcome) =>
                        sum + outcome.probability,
                    0
                );

                if (
                    !Number.isFinite(actualSum) ||
                    Math.abs(actualSum - 1) > 1e-12
                ) {
                    return held(
                        "invalid_consumption_probability",
                        side
                    );
                }

                for (const outcome of result.outcomes) {
                    if (
                        !Number.isFinite(outcome.probability) ||
                        outcome.probability <= 0 ||
                        outcome.probability > 1 ||
                        !validHP(outcome.state) ||
                        outcome.state.maxHP !==
                            branch.state[side].maxHP ||
                        outcome.state.currentHP <
                            branch.state[side].currentHP
                    ) {
                        return held(
                            "invalid_consumption_transition",
                            side
                        );
                    }

                    generatedBranches++;

                    if (
                        generatedBranches >
                        input.maxBranches
                    ) {
                        return held("branch_budget_exceeded");
                    }

                    const state = structuredClone(
                        branch.state
                    );

                    state[side] = structuredClone(
                        outcome.state
                    );

                    const event = {
                        side,
                        boundary: "update",
                        phase: input.phase,
                        reason: outcome.reason,
                        itemConsumed: outcome.itemConsumed,
                        consumedItem: outcome.consumedItem,
                        beforeHP:
                            branch.state[side].currentHP,
                        afterHP:
                            state[side].currentHP,
                        beforeItem:
                            branch.state[side].item,
                        afterItem:
                            state[side].item
                    };

                    nextBranches.push({
                        state,
                        probability:
                            branch.probability *
                            outcome.probability,
                        order: branch.order.slice(),
                        events: [
                            ...structuredClone(branch.events),
                            event
                        ]
                    });
                }
            }

            branches = nextBranches;
        }

        for (const branch of branches) {
            outcomes.push({
                ...branch,
                classification,
                replacementRequired: {
                    own:
                        classification === "ongoing" &&
                        branch.state.own.currentHP === 0 &&
                        input.ownBench > 0,
                    enemy:
                        classification === "ongoing" &&
                        branch.state.enemy.currentHP === 0 &&
                        input.enemyBench > 0
                }
            });
        }
    }

    const probabilitySum = outcomes.reduce(
        (sum, outcome) =>
            sum + outcome.probability,
        0
    );

    if (
        !Number.isFinite(probabilitySum) ||
        Math.abs(probabilitySum - 1) > 1e-12
    ) {
        return held("probability_not_conserved");
    }

    return {
        status: "evaluated",
        reason: classification === "ongoing"
            ? "confirmed_update_boundary"
            : "terminal_update_skipped",
        phase: input.phase,
        outcomes,
        probabilitySum,
        generatedBranches,
        maxBranches: input.maxBranches,
        updateBoundaryCalculated: true,
        orderModel:
            "caller_effective_speed_uniform_tie",
        boundarySource: "caller_confirmed",
        ...flags()
    };
}

module.exports = {
    PHASES,
    evaluateBerryUpdateBoundary
};
