"use strict";

const assert = require("node:assert/strict");

const {
    Pokemon,
    Generations
} = require("@smogon/calc");

const {
    getActions
} = require("../src/actions");

const {
    evaluateSpecialAttackInventory: evaluate
} = require(
    "../src/strategic_special_attack_inventory"
);

const {
    evaluateSpecialAttackScenarios: direct
} = require("../src/gen4_special_attack_score");

const {
    evaluateAttackScenarios: legacy
} = require("../src/strategic_attack_score");

const {
    DEFAULT_WEIGHTS
} = require("../src/strategic_action_score");

const gen = Generations.get(4);

function pokemon(species, options = {}) {
    const config = {
        level: 50,
        nature: "Hardy",
        ...options
    };

    config.curHP = new Pokemon(
        gen,
        species,
        config
    ).maxHP();

    return { species, config };
}

function flat(value) {
    return {
        ...structuredClone(value.config),
        species: value.species
    };
}

const own = pokemon("Bronzong", {
    nature: "Brave",
    ability: "Levitate",
    ivs: {
        hp: 31,
        atk: 31,
        def: 31,
        spa: 31,
        spd: 31,
        spe: 0
    }
});

const enemy = pokemon("Tyranitar", {
    ability: "Sand Stream"
});

const otherEnemy = pokemon("Gengar", {
    ability: "Levitate"
});

const scenarios = [
    {
        probability: 0.6,
        enemy,
        enemyMove: "Crunch"
    },
    {
        probability: 0.4,
        enemy: otherEnemy,
        enemyMove: "Shadow Ball"
    }
];

function request(moves, options = {}) {
    const hp = own.config.curHP;

    return {
        side: {
            pokemon: [
                {
                    ident: "p1: Bronzong",
                    details: "Bronzong, L50",
                    condition: `${hp}/${hp}`,
                    active: true
                },
                {
                    ident: "p1: Scizor",
                    details: "Scizor, L50",
                    condition: "100/100",
                    active: false
                },
                {
                    ident: "p1: Garchomp",
                    details: "Garchomp, L50",
                    condition: "100/100",
                    active: false
                }
            ]
        },

        active: [{
            trapped: false,
            moves: moves.map(move => ({
                move,
                pp: 10,
                maxpp: 10,
                disabled: false
            }))
        }],

        ...options
    };
}

function makeInput(
    moves,
    enemyScenarios = scenarios,
    trapped = false
) {
    const req = request(moves);

    req.active[0].trapped = trapped;

    return {
        request: req,
        own: structuredClone(own),
        ownMoves: [...moves],
        scenarios:
            structuredClone(enemyScenarios)
    };
}

function entry(result, action) {
    const item = result.inventory.entries.find(
        value => value.action === action
    );

    assert.ok(item, `Missing action: ${action}`);

    return item;
}

function near(actual, expected) {
    assert.ok(
        Number.isFinite(actual) &&
        Number.isFinite(expected) &&
        Math.abs(actual - expected) <= 1e-9,
        `${actual} != ${expected}`
    );
}

function verify(result, req) {
    assert.deepEqual(
        result.inventory.legalActions,
        getActions(req)
    );

    assert.deepEqual(
        result.inventory.entries.map(
            item => item.action
        ),
        getActions(req)
    );

    assert.equal(
        result.summary.allActionsAccountedFor,
        true
    );

    assert.equal(
        result.executionAuthorized,
        false
    );

    assert.equal(
        result.formalEvidenceAuthorized,
        false
    );

    assert.equal(
        result.productionSelectionAuthorized,
        false
    );

    assert.equal(
        result.diagnosticOnly,
        true
    );

    for (const item of result.inventory.entries) {
        assert.notEqual(
            item.evaluationStatus,
            "pending"
        );

        if (item.evaluationStatus !== "evaluated") {
            assert.equal(item.score, null);
        }
    }

    if (!result.summary.allActionsEvaluated) {
        assert.equal(
            result.diagnosticBestAction,
            null
        );
    }

    assert.equal(
        result.attackMetrics.length,
        result.details.length
    );
}

function compare(metric, expected) {
    for (const key of [
        "score",
        "expectedOwnHPLoss",
        "expectedEnemyHPLoss",
        "ownKOChance",
        "enemyKOChance",
        "firstChance"
    ]) {
        near(metric[key], expected[key]);
    }

    assert.equal(
        metric.scenarioCount,
        expected.scenarioCount
    );
}

async function main() {
    console.log("=== MIXED ACTION INVENTORY ===");

    const input = makeInput([
        "Earthquake",
        "Gyro Ball",
        "Hidden Power Ice",
        "Hypnosis"
    ]);

    const original = structuredClone(input);
    const result = await evaluate(input);

    verify(result, input.request);

    assert.equal(
        result.inventory.entries.length,
        6
    );

    assert.equal(
        result.attackMetrics.length,
        3
    );

    near(
        result.summary.evaluationCoverage,
        3 / 6
    );

    for (let slot = 1; slot <= 3; slot++) {
        const action = `move ${slot}`;
        const item = entry(result, action);

        assert.equal(
            item.evaluationStatus,
            "evaluated"
        );

        assert.equal(item.slot, slot);
        assert.equal(item.pp, 10);
        assert.equal(item.maxpp, 10);

        const expected = direct({
            own: input.own,
            ownMove: input.ownMoves[slot - 1],
            scenarios: input.scenarios
        });

        compare(
            result.attackMetrics.find(
                value => value.action === action
            ),
            expected
        );
    }

    for (const action of [
        "move 4",
        "switch 2",
        "switch 3"
    ]) {
        assert.equal(
            entry(result, action).evaluationStatus,
            "unsupported"
        );
    }

    assert.deepEqual(input, original);

    console.table(result.attackMetrics.map(
        item => ({
            action: item.action,
            move: item.move,
            score: item.score,
            firstChance: item.firstChance
        })
    ));

    console.log("Mixed inventory: PASS");

    console.log("=== SPECIAL MOVE COVERAGE ===");

    let specialCount = 0;

    for (const name of [
        "Gyro Ball",
        "Grass Knot",
        "Low Kick",
        "Hidden Power",
        "Hidden Power Ice",
        "Seismic Toss",
        "Night Shade",
        "Dragon Rage",
        "Sonic Boom"
    ]) {
        const fixture =
            makeInput([name], scenarios, true);

        const evaluated = await evaluate(fixture);

        verify(evaluated, fixture.request);

        assert.equal(
            evaluated.attackMetrics.length,
            1,
            name
        );

        assert.equal(
            entry(evaluated, "move 1").evaluationStatus,
            "evaluated",
            name
        );

        assert.equal(
            evaluated.diagnosticBestAction,
            "move 1"
        );

        compare(
            evaluated.attackMetrics[0],
            direct({
                own: fixture.own,
                ownMove: name,
                scenarios: fixture.scenarios
            })
        );

        specialCount++;
    }

    console.log(
        "Special move names:",
        `${specialCount}/9 PASS`
    );

    console.log("=== ATTACK COMBINATIONS ===");

    const combinations = new Set();

    for (const ownMove of [
        "Earthquake",
        "Gyro Ball"
    ]) {
        for (const enemyMove of [
            "Crunch",
            "Low Kick"
        ]) {
            const fixture = makeInput(
                [ownMove],
                [{
                    probability: 1,
                    enemy,
                    enemyMove
                }],
                true
            );

            const evaluated =
                await evaluate(fixture);

            verify(evaluated, fixture.request);

            assert.equal(
                evaluated.attackMetrics.length,
                1
            );

            for (const combination of
                evaluated.attackMetrics[0]
                    .attackCombinations
            ) {
                combinations.add(combination);
            }

            compare(
                evaluated.attackMetrics[0],
                direct({
                    own: fixture.own,
                    ownMove,
                    scenarios: fixture.scenarios
                })
            );
        }
    }

    assert.deepEqual(
        [...combinations].sort(),
        [
            "simple_simple",
            "simple_special",
            "special_simple",
            "special_special"
        ].sort()
    );

    console.log("Attack combinations: 4/4 PASS");

    console.log("=== LEGACY COMPATIBILITY ===");

    let compatibilityCount = 0;

    for (const move of [
        "Earthquake",
        "Psychic",
        "Stone Edge"
    ]) {
        for (const trickRoom of [false, true]) {
            const fixture = makeInput(
                [move],
                scenarios.map(scenario => ({
                    ...scenario,
                    trickRoom
                })),
                true
            );

            const evaluated =
                await evaluate(fixture);

            const expected = legacy({
                own: flat(fixture.own),
                ownMove: move,
                scenarios: fixture.scenarios.map(
                    scenario => ({
                        ...scenario,
                        enemy: flat(scenario.enemy)
                    })
                )
            });

            compare(
                evaluated.attackMetrics[0],
                expected
            );

            compatibilityCount++;
        }
    }

    console.log(
        "Legacy compatibility:",
        `${compatibilityCount}/6 PASS`
    );

    console.log("=== CUSTOM WEIGHTS ===");

    const weightedInput = {
        ...structuredClone(input),
        weights: {
            ...DEFAULT_WEIGHTS,
            knockout: 2,
            damage: 0.5
        }
    };

    const weighted =
        await evaluate(weightedInput);

    verify(weighted, weightedInput.request);

    for (const metric of weighted.attackMetrics) {
        compare(
            metric,
            direct({
                own: weightedInput.own,
                ownMove: metric.move,
                scenarios:
                    weightedInput.scenarios,
                weights: weightedInput.weights
            })
        );
    }

    console.log("Custom weights: PASS");

    console.log("=== LEGAL MOVE FILTERING ===");

    const filtered = makeInput(
        [
            "Earthquake",
            "Gyro Ball",
            "Hidden Power Ice",
            "Grass Knot"
        ],
        scenarios,
        true
    );

    filtered.request.active[0].moves[0].pp = 0;
    filtered.request.active[0].moves[1].disabled =
        true;

    const filteredResult =
        await evaluate(filtered);

    verify(filteredResult, filtered.request);

    assert.deepEqual(
        filteredResult.inventory.legalActions,
        ["move 3", "move 4"]
    );

    assert.equal(
        filteredResult.attackMetrics.length,
        2
    );

    assert.equal(
        filteredResult.summary.allActionsEvaluated,
        true
    );

    assert.ok(
        ["move 3", "move 4"].includes(
            filteredResult.diagnosticBestAction
        )
    );

    console.log("PP/disabled/trapped: PASS");

    console.log("=== HELD SCENARIO PROTECTION ===");

    for (const enemyMove of [
        "Protect",
        "Explosion",
        "Counter"
    ]) {
        const fixture = makeInput(
            ["Earthquake", "Gyro Ball"],
            [
                {
                    probability: 0.5,
                    enemy,
                    enemyMove: "Crunch"
                },
                {
                    probability: 0.5,
                    enemy,
                    enemyMove
                }
            ],
            true
        );

        const evaluated =
            await evaluate(fixture);

        verify(evaluated, fixture.request);

        assert.equal(
            evaluated.attackMetrics.length,
            0
        );

        assert.equal(
            evaluated.heldActions.length,
            2
        );

        for (const item of
            evaluated.inventory.entries
        ) {
            assert.equal(
                item.evaluationStatus,
                "unsupported"
            );

            assert.equal(item.score, null);
        }

        fixture.scenarios[0].probability = 1;
        fixture.scenarios[1].probability = 0;

        const zeroWeight =
            await evaluate(fixture);

        assert.equal(
            zeroWeight.attackMetrics.length,
            2
        );

        assert.equal(
            zeroWeight.activeScenarioCount,
            1
        );
    }

    const quickClaw = makeInput(
        ["Gyro Ball"],
        [{
            probability: 1,
            enemy: pokemon("Tyranitar", {
                item: "Quick Claw"
            }),
            enemyMove: "Crunch",
            enemyActivation: "unknown"
        }],
        true
    );

    const unresolved = await evaluate(quickClaw);

    assert.equal(
        unresolved.attackMetrics.length,
        0
    );

    assert.equal(
        unresolved.heldActions.length,
        1
    );

    assert.equal(
        unresolved.diagnosticBestAction,
        null
    );

    console.log("Held scenario protection: PASS");

    console.log("=== SPEED CONTEXT ===");

    const speedFixture = makeInput(
        ["Gyro Ball"],
        [{
            probability: 1,
            enemy,
            enemyMove: "Crunch",
            ownSpeedContext: {
                tailwind: true
            }
        }],
        true
    );

    const speedResult =
        await evaluate(speedFixture);

    compare(
        speedResult.attackMetrics[0],
        direct({
            own: speedFixture.own,
            ownMove: "Gyro Ball",
            scenarios: speedFixture.scenarios
        })
    );

    console.log("Speed context: PASS");

    console.log("=== UNSUPPORTED MOVE RETENTION ===");

    const pending = makeInput(
        [
            "Gyro Ball",
            "Explosion",
            "Protect",
            "Hypnosis"
        ],
        scenarios,
        true
    );

    const pendingResult =
        await evaluate(pending);

    verify(pendingResult, pending.request);

    assert.equal(
        pendingResult.attackMetrics.length,
        1
    );

    assert.equal(
        pendingResult.diagnosticBestAction,
        null
    );

    for (let slot = 2; slot <= 4; slot++) {
        assert.equal(
            entry(
                pendingResult,
                `move ${slot}`
            ).evaluationStatus,
            "unsupported"
        );
    }

    console.log("Unsupported move retention: PASS");

    console.log("=== NON ATTACK PHASES ===");

    for (const req of [
        request([], {
            forceSwitch: [true]
        }),
        request([], {
            teamPreview: true
        }),
        { wait: true }
    ]) {
        const evaluated =
            await evaluate({ request: req });

        verify(evaluated, req);

        assert.equal(
            evaluated.attackMetrics.length,
            0
        );

        assert.equal(
            evaluated.diagnosticBestAction,
            null
        );
    }

    console.log("Non attack phases: 3/3 PASS");

    console.log("=== INVALID INPUT REJECTION ===");

    const mutations = [
        value => {
            value.own.species = "Garchomp";
        },
        value => {
            value.own.config.level = 49;
        },
        value => {
            value.own.config.curHP--;
        },
        value => {
            value.request.side.pokemon[0].condition =
                "1/999";
        },
        value => {
            value.ownMoves[1] = "Explosion";
        },
        value => {
            value.ownMoves.pop();
        },
        value => {
            value.request.active[0].moves[0].pp =
                -1;
        },
        value => {
            value.request.active[0].moves[0].pp =
                11;
        },
        value => {
            value.request.active[0].moves[0].disabled =
                "false";
        },
        value => {
            value.scenarios[0].probability =
                -1;
        },
        value => {
            value.scenarios[0].probability =
                NaN;
        },
        value => {
            value.scenarios[0].probability =
                0.5;
        },
        value => {
            value.scenarios = [];
        },
        value => {
            value.scenarios[0].calculations =
                {};
        },
        value => {
            value.scenarios[0].ownMove =
                "Explosion";
        },
        value => {
            value.scenarios[0].score = 100;
        },
        value => {
            value.score = 100;
        },
        value => {
            value.executionAuthorized = true;
        },
        value => {
            value.own.config.species =
                "Garchomp";
        },
        value => {
            value.ownMoves[2] =
                "Hidden Power Fire";
        }
    ];

    for (const mutate of mutations) {
        const invalid = structuredClone(input);

        mutate(invalid);

        await assert.rejects(
            () => evaluate(invalid)
        );
    }

    console.log(
        "Invalid inputs:",
        `${mutations.length}/${mutations.length} PASS`
    );

    console.log("=== FAILURE ISOLATION ===");

    const invalidHiddenPower = makeInput(
        [
            "Earthquake",
            "Hidden Power Fire",
            "Gyro Ball"
        ],
        scenarios,
        true
    );

    const isolated =
        await evaluate(invalidHiddenPower);

    verify(
        isolated,
        invalidHiddenPower.request
    );

    assert.equal(
        entry(isolated, "move 1").evaluationStatus,
        "evaluated"
    );

    assert.equal(
        entry(isolated, "move 2").evaluationStatus,
        "failed"
    );

    assert.equal(
        entry(isolated, "move 3").evaluationStatus,
        "evaluated"
    );

    assert.equal(
        isolated.diagnosticBestAction,
        null
    );

    assert.deepEqual(
        await evaluate(input),
        result
    );

    console.log("Failure isolation: PASS");

    console.log("=== STRICT INPUT BINDING ===");

    const bindingBase = makeInput(
        [
            "Earthquake",
            "Gyro Ball",
            "Hidden Power Ice"
        ],
        scenarios,
        true
    );

    const bindingOriginal =
        structuredClone(bindingBase);

    const bindingExpected =
        await evaluate(bindingBase);

    assert.equal(
        bindingExpected.attackMetrics.length,
        3
    );

    const bindingCases = [
        {
            name: "Request-only burn",
            pattern: /status mismatch/,
            mutate(value) {
                value.request.side.pokemon[0]
                    .condition += " brn";
            }
        },
        {
            name: "Own-only burn",
            pattern: /status mismatch/,
            mutate(value) {
                value.own.config.status = "brn";
            }
        },
        {
            name: "Different status",
            pattern: /status mismatch/,
            mutate(value) {
                value.request.side.pokemon[0]
                    .condition += " par";

                value.own.config.status = "brn";
            }
        },
        {
            name: "Unknown request status",
            pattern: /Invalid Pokemon status/,
            mutate(value) {
                value.request.side.pokemon[0]
                    .condition += " unknown";
            }
        },
        {
            name: "Unknown own status",
            pattern: /Invalid Pokemon status/,
            mutate(value) {
                value.own.config.status = "unknown";
            }
        },
        {
            name: "Null own status",
            pattern: /Invalid Pokemon status/,
            mutate(value) {
                value.own.config.status = null;
            }
        },
        {
            name: "Side move mismatch",
            pattern: /side move mismatch/,
            mutate(value) {
                value.request.side.pokemon[0].moves = [
                    "earthquake",
                    "explosion",
                    "hiddenpowerice"
                ];
            }
        },
        {
            name: "Side move order mismatch",
            pattern: /side move mismatch/,
            mutate(value) {
                value.request.side.pokemon[0].moves = [
                    "gyroball",
                    "earthquake",
                    "hiddenpowerice"
                ];
            }
        },
        {
            name: "Side move count mismatch",
            pattern: /side move count mismatch/,
            mutate(value) {
                value.request.side.pokemon[0].moves = [
                    "earthquake"
                ];
            }
        },
        {
            name: "Invalid side move list",
            pattern: /side move count mismatch/,
            mutate(value) {
                value.request.side.pokemon[0].moves =
                    null;
            }
        },
        {
            name: "Side Hidden Power conflict",
            pattern: /side move mismatch/,
            mutate(value) {
                value.request.side.pokemon[0].moves = [
                    "earthquake",
                    "gyroball",
                    "hiddenpowerfire"
                ];
            }
        },
        {
            name: "Move name and ID conflict",
            pattern: /move name and ID mismatch/,
            mutate(value) {
                value.request.active[0]
                    .moves[0].id = "explosion";
            }
        },
        {
            name: "Typed Hidden Power ID conflict",
            pattern: /move name and ID mismatch/,
            mutate(value) {
                value.request.active[0]
                    .moves[2].id = "hiddenpowerfire";
            }
        },
        {
            name: "Unknown move metadata",
            pattern: /Invalid Gen 4 move/,
            mutate(value) {
                value.ownMoves[0] = "Unknown Move";

                value.request.active[0]
                    .moves[0].move = "Unknown Move";
            }
        }
    ];

    for (const item of bindingCases) {
        const invalid =
            structuredClone(bindingBase);

        item.mutate(invalid);

        const before =
            structuredClone(invalid);

        await assert.rejects(
            () => evaluate(invalid),
            item.pattern,
            item.name
        );

        assert.deepEqual(
            invalid,
            before,
            item.name
        );
    }

    console.log(
        "Binding rejection:",
        `${bindingCases.length}/${bindingCases.length} PASS`
    );

    const validCases = [
        {
            name: "Status omitted",
            mutate() {}
        },
        {
            name: "Healthy empty status",
            mutate(value) {
                value.own.config.status = "";
            }
        },
        {
            name: "Matching burn",
            mutate(value) {
                value.own.config.status = "brn";

                value.request.side.pokemon[0]
                    .condition += " brn";
            }
        },
        {
            name: "Matching paralysis",
            mutate(value) {
                value.own.config.status = "par";

                value.request.side.pokemon[0]
                    .condition += " par";
            }
        },
        {
            name: "Matching side move list",
            mutate(value) {
                value.request.side.pokemon[0].moves = [
                    "earthquake",
                    "gyroball",
                    "hiddenpowerice"
                ];
            }
        },
        {
            name: "Generic side Hidden Power",
            mutate(value) {
                value.request.side.pokemon[0].moves = [
                    "earthquake",
                    "gyroball",
                    "hiddenpower"
                ];
            }
        },
        {
            name: "Matching active move IDs",
            mutate(value) {
                value.request.active[0]
                    .moves[0].id = "earthquake";

                value.request.active[0]
                    .moves[1].id = "gyroball";

                value.request.active[0]
                    .moves[2].id = "hiddenpower";
            }
        },
        {
            name: "Typed side with generic active move",
            mutate(value) {
                value.ownMoves[2] = "Hidden Power";

                value.request.active[0]
                    .moves[2].move = "Hidden Power";

                value.request.side.pokemon[0].moves = [
                    "earthquake",
                    "gyroball",
                    "hiddenpowerice"
                ];
            }
        }
    ];

    for (const item of validCases) {
        const valid =
            structuredClone(bindingBase);

        item.mutate(valid);

        const before =
            structuredClone(valid);

        const actual =
            await evaluate(valid);

        verify(actual, valid.request);

        assert.equal(
            actual.attackMetrics.length,
            3,
            item.name
        );

        assert.equal(
            actual.summary.counts.failed,
            0,
            item.name
        );

        for (const metric of actual.attackMetrics) {
            compare(
                metric,
                direct({
                    own: valid.own,
                    ownMove: metric.move,
                    scenarios: valid.scenarios
                })
            );
        }

        assert.deepEqual(valid, before);
    }

    console.log(
        "Valid binding compatibility:",
        `${validCases.length}/${validCases.length} PASS`
    );

    assert.deepEqual(
        bindingBase,
        bindingOriginal
    );

    assert.deepEqual(
        await evaluate(bindingBase),
        bindingExpected
    );

    console.log("Binding failure recovery: PASS");
    console.log("Strict input binding: PASS");

    console.log("=== CONCURRENT EVALUATION ===");

    const concurrent = await Promise.all(
        Array.from(
            { length: 32 },
            () => evaluate(input)
        )
    );

    for (const item of concurrent) {
        assert.deepEqual(item, result);
    }

    console.log("Concurrency: 32/32 PASS");

    console.log("=== REPRODUCIBILITY ===");

    const repetitions = 200;
    const start = performance.now();

    for (let i = 0; i < repetitions; i++) {
        assert.deepEqual(
            await evaluate(input),
            result
        );
    }

    const elapsed =
        performance.now() - start;

    assert.deepEqual(input, original);

    console.log(
        "Reproducibility:",
        `${repetitions}/${repetitions} PASS`
    );

    console.log(
        "Mean inventory evaluation ms:",
        (elapsed / repetitions).toFixed(6)
    );

    console.log("Input preservation: PASS");
    console.log("Diagnostic authorization: PASS");
    console.log("SPECIAL ATTACK INVENTORY: PASS");
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
