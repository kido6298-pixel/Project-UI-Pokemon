"use strict";

const assert = require("node:assert/strict");
const { performance } = require("node:perf_hooks");

const {
    buildActionInventory
} = require("../src/strategic_action_inventory");

const {
    SCORE_SCALE,
    DEFAULT_WEIGHTS,
    createComponents,
    calculateScore,
    evaluateOutcomeDistribution,
    evaluateActionInventory
} = require("../src/strategic_action_score");

let assertions = 0;

function equal(actual, expected) {
    assert.deepEqual(actual, expected);
    assertions++;
}

function near(actual, expected) {
    assert.ok(
        Math.abs(actual - expected) < 1e-9,
        `${actual} != ${expected}`
    );

    assertions++;
}

function rejects(callback) {
    assert.throws(callback);
    assertions++;
}

async function rejectsAsync(callback) {
    await assert.rejects(callback);
    assertions++;
}

function fixture() {
    return {
        side: {
            pokemon: [
                {
                    details: "Bronzong, L50",
                    condition: "100/150",
                    active: true
                },
                {
                    details: "Garchomp, L50",
                    condition: "180/180",
                    active: false
                },
                {
                    details: "Tyranitar, L50",
                    condition: "207/207",
                    active: false
                }
            ]
        },
        active: [{
            moves: [
                {move: "Gyro Ball", pp: 8, maxpp: 8},
                {move: "Earthquake", pp: 16, maxpp: 16},
                {move: "Hypnosis", pp: 32, maxpp: 32},
                {move: "Explosion", pp: 5, maxpp: 5}
            ]
        }]
    };
}

function outcome(probability, components) {
    return {
        probability,
        components: createComponents(components)
    };
}

function evaluated(components) {
    return {
        status: "evaluated",
        outcomes: [outcome(1, components)]
    };
}

async function main() {
    console.log("=== COMMON SCORE TESTS ===");

    near(calculateScore(createComponents()).score, 0);

    const attack = calculateScore(
        createComponents({
            damage: 0.6,
            survival: -0.2,
            knockout: 0.4,
            risk: 0.1
        })
    );

    near(attack.score, 0.75);
    near(attack.contributions.risk, -0.05);

    const recovery = calculateScore(
        createComponents({
            survival: 0.5,
            future: 0.2
        })
    );

    near(recovery.score, 0.67);

    const setup = calculateScore(
        createComponents({
            boost: 0.5,
            future: 0.4,
            risk: 0.2
        })
    );

    near(setup.score, 0.54);

    const switching = calculateScore(
        createComponents({
            survival: 0.3,
            position: 0.6,
            cost: 0.1
        })
    );

    near(switching.score, 0.5);

    const explosion = calculateScore(
        createComponents({
            damage: 1,
            knockout: 1,
            survival: -1,
            cost: 0.2
        })
    );

    near(explosion.score, 0.8);

    equal(attack.scale, SCORE_SCALE);

    console.log("Common score calculations: PASS");

    console.log("=== PROBABILITY WEIGHTED OUTCOMES ===");

    const distribution = [
        outcome(0.6, {
            status: 1,
            future: 0.4
        }),
        outcome(0.4, {
            survival: -0.3
        })
    ];

    const before = structuredClone(distribution);

    const expected = evaluateOutcomeDistribution(
        distribution
    );

    near(expected.components.status, 0.6);
    near(expected.components.future, 0.24);
    near(expected.components.survival, -0.12);
    near(expected.score, 0.444);

    equal(distribution, before);

    const reversed = evaluateOutcomeDistribution(
        [...distribution].reverse()
    );

    near(reversed.score, expected.score);

    console.log("Expected utility: PASS");

    console.log("=== INVALID INPUT REJECTION ===");

    for (const value of [
        NaN, Infinity, -Infinity, null,
        undefined, "0.5", 1.1, -1.1
    ]) {
        rejects(() => createComponents({
            damage: value
        }));
    }

    rejects(() => createComponents({risk: -0.1}));
    rejects(() => createComponents({cost: -0.1}));
    rejects(() => createComponents({unknown: 1}));
    rejects(() => calculateScore({damage: 1}));

    for (const value of [
        NaN, Infinity, -1, 11, null, "1"
    ]) {
        rejects(() => calculateScore(
            createComponents(),
            {...DEFAULT_WEIGHTS, damage: value}
        ));
    }

    for (const outcomes of [
        [],
        [outcome(0.5, {})],
        [outcome(0.8, {}), outcome(0.8, {})],
        [outcome(-0.1, {}), outcome(1.1, {})],
        [outcome(NaN, {})],
        [outcome(Infinity, {})],
        [{probability: 1, components: {damage: 1}}]
    ]) {
        rejects(() =>
            evaluateOutcomeDistribution(outcomes)
        );
    }

    console.log("Invalid input rejection: PASS");

    console.log("=== INVENTORY EVALUATION ===");

    const inventory = buildActionInventory(fixture());
    const original = structuredClone(inventory);

    const registry = {
        simple_attack: () => evaluated({
            damage: 0.6,
            survival: -0.2
        }),

        complex_attack: entry => evaluated({
            damage: entry.action === "move 4"
                ? 1
                : 0.4,
            survival: entry.action === "move 4"
                ? -1
                : -0.1
        }),

        status_move: () => ({
            status: "evaluated",
            outcomes: distribution
        }),

        switch: () => evaluated({
            survival: 0.3,
            position: 0.2
        })
    };

    const complete = await evaluateActionInventory(
        inventory,
        registry
    );

    equal(inventory, original);
    equal(complete.summary.managementCoverage, 1);
    equal(complete.summary.evaluationCoverage, 1);
    equal(complete.summary.allActionsEvaluated, true);
    equal(complete.diagnosticBestAction, "move 3");
    equal(complete.executionAuthorized, false);
    equal(complete.formalEvidenceAuthorized, false);
    equal(complete.diagnosticOnly, true);

    console.table(complete.ranked);

    const incomplete = await evaluateActionInventory(
        inventory,
        {
            simple_attack: registry.simple_attack
        }
    );

    equal(incomplete.summary.counts.evaluated, 1);
    equal(incomplete.summary.counts.unsupported, 5);
    equal(incomplete.diagnosticBestAction, null);
    equal(incomplete.summary.allActionsAccountedFor, true);

    const failed = await evaluateActionInventory(
        inventory,
        {
            ...registry,
            status_move: () => {
                throw new Error("synthetic_failure");
            }
        }
    );

    equal(failed.summary.counts.failed, 1);
    equal(failed.summary.counts.evaluated, 5);
    equal(failed.diagnosticBestAction, null);

    const unsupported = await evaluateActionInventory(
        inventory,
        {
            ...registry,
            status_move: () => ({
                status: "unsupported",
                reason: "not_implemented"
            })
        }
    );

    equal(unsupported.summary.counts.unsupported, 1);
    equal(unsupported.diagnosticBestAction, null);

    await rejectsAsync(() =>
        evaluateActionInventory(
            complete.inventory,
            registry
        )
    );

    const malformed = await evaluateActionInventory(
        inventory,
        {
            ...registry,
            status_move: () => ({
                status: "evaluated",
                outcomes: [outcome(0.5, {})]
            })
        }
    );

    equal(malformed.summary.counts.failed, 1);
    equal(malformed.diagnosticBestAction, null);

    const tied = await evaluateActionInventory(
        inventory,
        Object.fromEntries(
            Object.keys(registry).map(
                key => [key, () => evaluated({})]
            )
        )
    );

    equal(
        tied.ranked.map(entry => entry.action),
        inventory.legalActions
    );

    equal(tied.diagnosticBestAction, "move 1");

    console.log("Inventory evaluation: PASS");

    console.log("=== CONTEXT ISOLATION ===");

    const context = {
        own: {hp: 100},
        enemy: {hp: 50}
    };

    const contextBefore = structuredClone(context);

    const isolated = await evaluateActionInventory(
        inventory,
        Object.fromEntries(
            Object.keys(registry).map(key => [
                key,
                (entry, ctx) => {
                    equal(ctx.own.hp, 100);
                    equal(ctx.enemy.hp, 50);

                    ctx.own.hp = 0;
                    ctx.enemy.hp = 0;
                    entry.action = "move 99";

                    return evaluated({damage: 0.1});
                }
            ])
        ),
        context
    );

    equal(context, contextBefore);
    equal(inventory, original);
    equal(isolated.summary.allActionsEvaluated, true);

    console.log("Context isolation: PASS");

    console.log("=== CONCURRENT EVALUATION ===");

    const concurrent = await Promise.all(
        Array.from({length: 64}, () =>
            evaluateActionInventory(
                inventory,
                registry
            )
        )
    );

    for (const result of concurrent) {
        equal(result, complete);
    }

    console.log("Concurrent evaluations: 64/64 PASS");

    console.log("=== SCORE STRESS TEST ===");

    const started = performance.now();

    for (let i = 0; i < 10000; i++) {
        const probability = (i % 101) / 100;

        const result = evaluateOutcomeDistribution([
            outcome(probability, {damage: 1}),
            outcome(1-probability, {survival: -1})
        ]);

        near(result.score, 2*probability-1);
    }

    console.log("Score stress cases: 10000/10000");

    console.log(
        "Score stress elapsed ms: " +
        (performance.now()-started).toFixed(3)
    );

    console.log("=== INVENTORY STRESS TEST ===");

    const inventoryStarted = performance.now();

    for (let i = 0; i < 1000; i++) {
        const result = await evaluateActionInventory(
            inventory,
            registry
        );

        equal(result, complete);
    }

    console.log("Inventory stress cases: 1000/1000");

    console.log(
        "Inventory stress elapsed ms: " +
        (performance.now()-inventoryStarted).toFixed(3)
    );

    equal(inventory, original);
    equal(distribution, before);

    console.log("Assertions: " + assertions);
    console.log("STRATEGIC ACTION SCORE: PASS");
}

main().catch(error => {
    console.error(error.stack || error);
    process.exitCode = 1;
});
