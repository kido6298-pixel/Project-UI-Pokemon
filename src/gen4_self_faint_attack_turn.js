"use strict";

const FLAGS = Object.freeze({
    diagnosticOnly: true,
    executionAuthorized: false,
    formalEvidenceAuthorized: false,
    productionSelectionAuthorized: false,
    turnOutcomeCalculated: false,
    battleResultCalculated: false,
    residualCalculated: false
});

const EPSILON = 1e-9;

function isObject(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function probability(value, label) {
    if (!Number.isFinite(value) ||
        value < 0 || value > 1) {
        throw new RangeError("Invalid " + label);
    }
}

function validatePokemon(pokemon, label) {
    if (!isObject(pokemon) ||
        typeof pokemon.species !== "string" ||
        !pokemon.species.trim() ||
        !isObject(pokemon.config)) {
        throw new TypeError("Invalid Pokemon: " + label);
    }

    const hp = pokemon.config.curHP;

    if (!Number.isSafeInteger(hp) ||
        hp < 1 || hp > 714) {
        throw new RangeError("Invalid initial HP: " + label);
    }

    if (typeof pokemon.config.item !== "string") {
        throw new TypeError("Unresolved item: " + label);
    }
}

function opposite(side) {
    return side === "own" ? "enemy" : "own";
}

function itemId(item) {
    return item.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function validateActionOutcome(outcome, actor, target) {
    if (!isObject(outcome)) {
        throw new TypeError("Invalid action outcome");
    }

    probability(outcome.probability, "action probability");

    for (const [hp, before] of [
        [outcome.ownHP, actor.config.curHP],
        [outcome.enemyHP, target.config.curHP]
    ]) {
        if (!Number.isSafeInteger(hp) ||
            hp < 0 || hp > before) {
            throw new RangeError("Invalid action HP");
        }
    }

    if (typeof outcome.reason !== "string" ||
        !outcome.reason.trim()) {
        throw new Error("Missing action reason");
    }

    if (!Array.isArray(outcome.faintOrder)) {
        throw new Error("Missing faint order");
    }

    const expected = [];

    if (actor.config.curHP > 0 && outcome.ownHP === 0) {
        expected.push("own");
    }

    if (target.config.curHP > 0 && outcome.enemyHP === 0) {
        expected.push("enemy");
    }

    const actual = outcome.faintOrder;

    if (actual.length !== expected.length ||
        new Set(actual).size !== actual.length ||
        actual.some(side => !expected.includes(side))) {
        throw new Error("Invalid faint order");
    }

    const consumed = outcome.consumedEnemyItem;

    if (consumed !== null &&
        (typeof consumed !== "string" ||
         !itemId(consumed) ||
         itemId(consumed) !== itemId(target.config.item))) {
        throw new Error("Invalid consumed item");
    }
}

function held(reason, details = {}) {
    return {
        status: "held",
        reason,
        details,
        outcomes: [],
        probabilitySum: null,
        score: null,
        attackExchangeCalculated: false,
        ...FLAGS
    };
}

function evaluateConditionalAttackExchange(input, resolveAction) {
    if (!isObject(input) ||
        typeof resolveAction !== "function") {
        throw new TypeError("Invalid exchange input");
    }

    const allowed = [
        "own", "enemy",
        "ownMove", "enemyMove",
        "firstChance", "maxBranches"
    ];

    for (const key of Object.keys(input)) {
        if (!allowed.includes(key)) {
            throw new Error("Unsupported exchange field: " + key);
        }
    }

    const stable = structuredClone(input);

    validatePokemon(stable.own, "own");
    validatePokemon(stable.enemy, "enemy");

    for (const move of [stable.ownMove, stable.enemyMove]) {
        if (typeof move !== "string" || !move.trim()) {
            throw new TypeError("Invalid move");
        }
    }

    probability(stable.firstChance, "firstChance");

    const maxBranches = stable.maxBranches ?? 4096;

    if (!Number.isSafeInteger(maxBranches) ||
        maxBranches < 1 || maxBranches > 100000) {
        throw new RangeError("Invalid branch budget");
    }

    const moves = {
        own: stable.ownMove,
        enemy: stable.enemyMove
    };

    let generatedBranches = 0;

    function initialState(first, weight) {
        return {
            own: structuredClone(stable.own),
            enemy: structuredClone(stable.enemy),
            probability: weight,
            firstActor: first,
            faintOrder: [],
            consumedItems: [],
            actions: []
        };
    }

    function applyAction(state, side) {
        const targetSide = opposite(side);
        const actor = state[side];
        const target = state[targetSide];

        if (actor.config.curHP === 0 ||
            target.config.curHP === 0) {
            const next = structuredClone(state);

            next.actions.push({
                side,
                move: moves[side],
                reason: actor.config.curHP === 0
                    ? "user_already_fainted"
                    : "no_target",
                resolverInvoked: false
            });

            return {states: [next]};
        }

        const result = resolveAction({
            side,
            own: structuredClone(actor),
            enemy: structuredClone(target),
            move: moves[side]
        });

        if (!isObject(result)) {
            throw new Error("Invalid resolver result");
        }

        if (result.status === "held" ||
            result.status === "unsupported") {
            return {
                held: true,
                reason: result.reason ?? "unresolved_action",
                side,
                move: moves[side]
            };
        }

        if (result.status !== "evaluated" ||
            !Array.isArray(result.outcomes) ||
            result.outcomes.length === 0) {
            throw new Error("Invalid evaluated action");
        }

        let total = 0;

        for (const outcome of result.outcomes) {
            validateActionOutcome(outcome, actor, target);
            total += outcome.probability;
        }

        if (Math.abs(total - 1) > EPSILON) {
            throw new Error("Invalid action probability sum");
        }

        const positive = result.outcomes.filter(
            outcome => outcome.probability > 0
        );

        if (generatedBranches + positive.length > maxBranches) {
            return {
                held: true,
                reason: "exchange_branch_budget_exceeded",
                side
            };
        }

        const states = [];

        for (const outcome of positive) {
            generatedBranches++;

            const next = structuredClone(state);

            next.probability *= outcome.probability / total;

            next[side].config.curHP = outcome.ownHP;
            next[targetSide].config.curHP = outcome.enemyHP;

            if (outcome.consumedEnemyItem !== null) {
                next[targetSide].config.item = "";

                next.consumedItems.push({
                    side: targetSide,
                    item: outcome.consumedEnemyItem
                });
            }

            for (const fainted of outcome.faintOrder) {
                next.faintOrder.push(
                    fainted === "own" ? side : targetSide
                );
            }

            next.actions.push({
                side,
                move: moves[side],
                reason: outcome.reason,
                resolverInvoked: true
            });

            states.push(next);
        }

        return {states};
    }

    const outcomes = [];

    for (const [first, weight] of [
        ["own", stable.firstChance],
        ["enemy", 1 - stable.firstChance]
    ]) {
        if (weight === 0) continue;

        const initial = initialState(first, weight);
        const firstResult = applyAction(initial, first);

        if (firstResult.held) {
            return held(firstResult.reason, {
                side: firstResult.side,
                move: firstResult.move ?? null,
                generatedBranches
            });
        }

        for (const intermediate of firstResult.states) {
            const secondResult = applyAction(
                intermediate,
                opposite(first)
            );

            if (secondResult.held) {
                return held(secondResult.reason, {
                    side: secondResult.side,
                    move: secondResult.move ?? null,
                    generatedBranches
                });
            }

            for (const final of secondResult.states) {
                outcomes.push({
                    probability: final.probability,
                    firstActor: final.firstActor,
                    ownHP: final.own.config.curHP,
                    enemyHP: final.enemy.config.curHP,
                    ownItem: final.own.config.item,
                    enemyItem: final.enemy.config.item,
                    faintOrder: final.faintOrder,
                    consumedItems: final.consumedItems,
                    actions: final.actions
                });
            }
        }
    }

    const total = outcomes.reduce(
        (sum, outcome) => sum + outcome.probability,
        0
    );

    if (!outcomes.length ||
        Math.abs(total - 1) > EPSILON) {
        throw new Error("Invalid exchange probability sum");
    }

    for (const outcome of outcomes) {
        outcome.probability /= total;
    }

    function weighted(fn) {
        return outcomes.reduce(
            (sum, outcome) =>
                sum + outcome.probability * fn(outcome),
            0
        );
    }

    return {
        status: "evaluated",
        mechanicsCoverage: "conditional_attack_exchange_core",
        orderSource: "caller_supplied",
        actionSource: "caller_supplied_resolver",
        outcomes,
        probabilitySum: weighted(() => 1),
        expectedOwnHP: weighted(o => o.ownHP),
        expectedEnemyHP: weighted(o => o.enemyHP),
        ownKOChance: weighted(o => Number(o.ownHP === 0)),
        enemyKOChance: weighted(o => Number(o.enemyHP === 0)),
        bothKOChance: weighted(o =>
            Number(o.ownHP === 0 && o.enemyHP === 0)
        ),
        generatedBranches,
        maxBranches,
        attackExchangeCalculated: true,
        ...FLAGS
    };
}

module.exports = Object.freeze({
    evaluateConditionalAttackExchange
});
