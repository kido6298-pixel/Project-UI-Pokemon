"use strict";

const assert = require("node:assert/strict");

const {
    reconcileResidualLifecycle,
    wrapResidualResolver,
    collectVolatileDamageEvents,
    evaluateVolatileDamageIntegration
} = require(
    "../src/gen4_residual_volatile_damage_integration"
);

const {
    collectAbilityResidualEvents
} = require("../src/gen4_residual_ability_schedule");

let passed = 0;
let failed = 0;

function test(name, callback) {
    try {
        callback();
        passed++;
    } catch (error) {
        failed++;
        console.error(
            "FAIL " + name + ": " + error.message
        );
    }
}

function member(id, options = {}) {
    const value = {
        memberId: id,
        species: "Blastoise",
        currentHP: 154,
        maxHP: 154,
        baseMaxHP: 154,
        ability: "Torrent",
        abilitySuppressed: false,
        active: true,
        activeTurns: 1,
        fainted: false,
        status: "slp",
        toxicCounter: 0,
        sleepState: {remaining: 4},
        volatiles: {
            nightmare: {active: true},
            curse: {active: true}
        },
        boosts: {
            atk: 0,
            def: 0,
            spa: 0,
            spd: 0,
            spe: 0,
            accuracy: 0,
            evasion: 0
        },
        ...options
    };

    value.config = {
        curHP: value.currentHP,
        ability: value.ability,
        status: value.status
    };

    return value;
}

function board() {
    return {
        own: member("own-1", {
            ability: "Shed Skin"
        }),
        enemy: member("enemy-1", {
            status: "",
            sleepState: null,
            volatiles: {}
        }),
        field: {}
    };
}

function setHP(pokemon, hp) {
    pokemon.currentHP = hp;
    pokemon.config.curHP = hp;
    pokemon.fainted = hp === 0;
}

function cure(pokemon) {
    pokemon.status = "";
    pokemon.config.status = "";
    pokemon.toxicCounter = 0;
    pokemon.sleepState = null;
}

function noOp(input) {
    return {
        status: "evaluated",
        outcomes: [{
            state: input.state,
            probability: 1,
            reason: "test_noop"
        }]
    };
}

function metadata(events) {
    return Object.fromEntries(
        events.map(event => [
            event.id,
            {
                priority: 0,
                effectOrder: 0
            }
        ])
    );
}

function integrationInput(state = board()) {
    const abilities =
        collectAbilityResidualEvents(state);

    const volatiles =
        collectVolatileDamageEvents(state);

    assert.equal(abilities.status, "evaluated");
    assert.equal(volatiles.status, "evaluated");

    return {
        state,
        ownBench: 1,
        enemyBench: 1,
        baseEvents: [],
        abilityMetadata: metadata(abilities.events),
        volatileMetadata: metadata(volatiles.events),
        speeds: {
            own: 100,
            enemy: 90
        },
        trickRoom: false,
        speedEvidenceConfirmed: true,
        handlerMetadataConfirmed: true,
        coverageConfirmed: true,
        maxBranches: 4096
    };
}

function evaluated(result) {
    assert.equal(
        result.status,
        "evaluated",
        JSON.stringify(result)
    );

    return result;
}

function held(result) {
    assert.equal(
        result.status,
        "held",
        JSON.stringify(result)
    );
}

function has(pokemon, effect) {
    return pokemon.volatiles?.[effect]?.active === true;
}

function probability(outcomes, predicate) {
    return outcomes.filter(predicate).reduce(
        (sum, outcome) => sum + outcome.probability,
        0
    );
}

function close(actual, expected) {
    assert.ok(
        Math.abs(actual - expected) < 1e-9,
        `${actual} != ${expected}`
    );
}

for (const side of ["own", "enemy"]) {
    test(side + " sleep cure", () => {
        const before = board();

        before[side] = member(side + "-1");

        const after = structuredClone(before);

        cure(after[side]);

        const original = structuredClone({
            before,
            after
        });

        const result = evaluated(
            reconcileResidualLifecycle({
                before,
                after
            })
        );

        assert.equal(
            has(result.state[side], "nightmare"),
            false
        );

        assert.equal(
            has(result.state[side], "curse"),
            true
        );

        assert.deepEqual(
            {before, after},
            original
        );
    });

    test(side + " faint cleanup", () => {
        const before = board();

        before[side] = member(side + "-1");

        const after = structuredClone(before);

        setHP(after[side], 0);

        const result = evaluated(
            reconcileResidualLifecycle({
                before,
                after
            })
        );

        assert.equal(
            has(result.state[side], "nightmare"),
            false
        );

        assert.equal(
            has(result.state[side], "curse"),
            false
        );
    });
}

test("atomic double faint cleanup", () => {
    const before = board();

    before.enemy = member("enemy-1");

    const after = structuredClone(before);

    setHP(after.own, 0);
    setHP(after.enemy, 0);

    const result = evaluated(
        reconcileResidualLifecycle({
            before,
            after
        })
    );

    for (const side of ["own", "enemy"]) {
        assert.equal(
            has(result.state[side], "nightmare"),
            false
        );

        assert.equal(
            has(result.state[side], "curse"),
            false
        );
    }

    assert.equal(result.transitions.length, 2);
});

test("unchanged sleeping state preserved", () => {
    const before = board();

    const result = evaluated(
        reconcileResidualLifecycle({
            before,
            after: before
        })
    );

    assert.deepEqual(result.state, before);
    assert.equal(result.transitions.length, 0);
    assert.notEqual(result.state, before);
});

test("identity change held", () => {
    const before = board();
    const after = structuredClone(before);

    after.own.memberId = "own-2";

    held(reconcileResidualLifecycle({
        before,
        after
    }));
});

test("revival held", () => {
    const before = board();

    setHP(before.own, 0);

    const after = structuredClone(before);

    setHP(after.own, 1);

    held(reconcileResidualLifecycle({
        before,
        after
    }));
});

test("unknown status held", () => {
    const before = board();
    const after = structuredClone(before);

    after.own.statusKnown = false;

    held(reconcileResidualLifecycle({
        before,
        after
    }));
});

test("conflicting status held", () => {
    const before = board();
    const after = structuredClone(before);

    after.own.status = "";

    held(reconcileResidualLifecycle({
        before,
        after
    }));
});

test("unknown volatile held", () => {
    const before = board();
    const after = structuredClone(before);

    after.own.volatiles.curse = "unknown";

    held(reconcileResidualLifecycle({
        before,
        after
    }));
});

test("collect only active damage events", () => {
    const result = evaluated(
        collectVolatileDamageEvents(board())
    );

    assert.equal(result.events.length, 2);

    assert.ok(result.events.every(
        event => event.side === "own"
    ));
});

test("collection omits fainted members", () => {
    const state = board();

    setHP(state.own, 0);

    const result = evaluated(
        collectVolatileDamageEvents(state)
    );

    assert.equal(result.events.length, 0);
});

test("wrapper preserves probability branches", () => {
    const state = board();

    const resolver = wrapResidualResolver(input => {
        const cured = structuredClone(input.state);

        cure(cured.own);

        return {
            status: "evaluated",
            outcomes: [
                {
                    state: cured,
                    probability: 0.33,
                    reason: "cured"
                },
                {
                    state: input.state,
                    probability: 0.67,
                    reason: "retained"
                }
            ]
        };
    });

    const result = evaluated(resolver({
        event: {id: "test"},
        state
    }));

    assert.equal(result.outcomes.length, 2);

    assert.equal(
        has(result.outcomes[0].state.own, "nightmare"),
        false
    );

    assert.equal(
        has(result.outcomes[1].state.own, "nightmare"),
        true
    );

    close(result.outcomes[0].probability, 0.33);
    close(result.outcomes[1].probability, 0.67);

    assert.equal(has(state.own, "nightmare"), true);
});

test("wrapper isolates mutating resolver", () => {
    const state = board();
    const original = structuredClone(state);

    const resolver = wrapResidualResolver(input => {
        cure(input.state.own);

        return noOp(input);
    });

    evaluated(resolver({
        event: {id: "test"},
        state
    }));

    assert.deepEqual(state, original);
});

test("wrapper rejects invalid probability", () => {
    const resolver = wrapResidualResolver(input => ({
        status: "evaluated",
        outcomes: [{
            state: input.state,
            probability: 0.5,
            reason: "invalid"
        }]
    }));

    held(resolver({
        event: {id: "test"},
        state: board()
    }));
});

test("wrapper propagates held", () => {
    const resolver = wrapResidualResolver(() => ({
        status: "held",
        reason: "unknown"
    }));

    held(resolver({
        event: {id: "test"},
        state: board()
    }));
});

test("wrapper catches resolver exception", () => {
    const resolver = wrapResidualResolver(() => {
        throw new Error("test");
    });

    held(resolver({
        event: {id: "test"},
        state: board()
    }));
});

test("Shed Skin integrated 33/67", () => {
    const input = integrationInput();
    const original = structuredClone(input);

    const result = evaluated(
        evaluateVolatileDamageIntegration(
            input,
            noOp
        )
    );

    close(probability(
        result.outcomes,
        outcome => outcome.state.own.currentHP === 116
    ), 0.33);

    close(probability(
        result.outcomes,
        outcome => outcome.state.own.currentHP === 78
    ), 0.67);

    close(result.expectedOwnHP, 90.54);

    for (const outcome of result.outcomes) {
        assert.equal(
            has(outcome.state.own, "nightmare"),
            outcome.state.own.status === "slp"
        );

        assert.equal(
            has(outcome.state.own, "curse"),
            true
        );
    }

    assert.deepEqual(input, original);

    assert.equal(result.diagnosticOnly, true);
    assert.equal(result.executionAuthorized, false);
    assert.equal(result.productionSelectionAuthorized, false);
});

test("Nightmare and Curse without Shed Skin", () => {
    const state = board();

    state.own.ability = "Torrent";
    state.own.config.ability = "Torrent";

    const result = evaluated(
        evaluateVolatileDamageIntegration(
            integrationInput(state),
            noOp
        )
    );

    close(result.expectedOwnHP, 78);
});

test("Magic Guard blocks both effects", () => {
    const state = board();

    state.own.ability = "Magic Guard";
    state.own.config.ability = "Magic Guard";

    const result = evaluated(
        evaluateVolatileDamageIntegration(
            integrationInput(state),
            noOp
        )
    );

    close(result.expectedOwnHP, 154);
});

test("suppressed Magic Guard", () => {
    const state = board();

    state.own.ability = "Magic Guard";
    state.own.config.ability = "Magic Guard";
    state.own.abilitySuppressed = true;

    const result = evaluated(
        evaluateVolatileDamageIntegration(
            integrationInput(state),
            noOp
        )
    );

    close(result.expectedOwnHP, 78);
});

function addBase(input, event) {
    input.baseEvents.push({
        event,
        priority: 0,
        effectOrder: 0
    });
}

function weatherEvent() {
    return {
        id: "test_weather",
        order: 8,
        subOrder: 0,
        mode: "atomic",
        side: null
    };
}

test("early sleep cure before Nightmare", () => {
    const input = integrationInput();

    addBase(input, weatherEvent());

    const result = evaluated(
        evaluateVolatileDamageIntegration(
            input,
            ({state}) => {
                cure(state.own);

                return {
                    status: "evaluated",
                    outcomes: [{
                        state,
                        probability: 1,
                        reason: "controlled_cure"
                    }]
                };
            }
        )
    );

    close(result.expectedOwnHP, 116);

    for (const outcome of result.outcomes) {
        assert.equal(
            has(outcome.state.own, "nightmare"),
            false
        );
    }
});

for (const bench of [0, 1]) {
    test("early faint bench " + bench, () => {
        const input = integrationInput();

        input.ownBench = bench;

        addBase(input, weatherEvent());

        const result = evaluated(
            evaluateVolatileDamageIntegration(
                input,
                ({state}) => {
                    setHP(state.own, 0);

                    return {
                        status: "evaluated",
                        outcomes: [{
                            state,
                            probability: 1,
                            reason: "controlled_faint"
                        }]
                    };
                }
            )
        );

        close(result.expectedOwnHP, 0);

        for (const outcome of result.outcomes) {
            assert.equal(
                has(outcome.state.own, "nightmare"),
                false
            );

            assert.equal(
                has(outcome.state.own, "curse"),
                false
            );

            assert.equal(
                outcome.classification,
                bench === 0 ? "loss" : "ongoing"
            );
        }
    });
}

test("atomic final double faint", () => {
    const input = integrationInput();

    input.ownBench = 0;
    input.enemyBench = 0;

    addBase(input, weatherEvent());

    const result = evaluated(
        evaluateVolatileDamageIntegration(
            input,
            ({state}) => {
                setHP(state.own, 0);
                setHP(state.enemy, 0);

                return {
                    status: "evaluated",
                    outcomes: [{
                        state,
                        probability: 1,
                        reason: "controlled_double_faint"
                    }]
                };
            }
        )
    );

    close(result.drawChance, 1);

    for (const outcome of result.outcomes) {
        assert.equal(
            has(outcome.state.own, "curse"),
            false
        );
    }
});

for (const bench of [0, 1]) {
    test("Nightmare lethal bench " + bench, () => {
        const state = board();

        state.own.ability = "Torrent";
        state.own.config.ability = "Torrent";

        setHP(state.own, 1);

        const input = integrationInput(state);

        input.ownBench = bench;

        const result = evaluated(
            evaluateVolatileDamageIntegration(
                input,
                noOp
            )
        );

        close(result.expectedOwnHP, 0);

        for (const outcome of result.outcomes) {
            assert.equal(
                has(outcome.state.own, "nightmare"),
                false
            );

            assert.equal(
                has(outcome.state.own, "curse"),
                false
            );

            assert.equal(
                outcome.classification,
                bench === 0 ? "loss" : "ongoing"
            );
        }
    });
}

test("Bad Dreams source faster", () => {
    const state = board();

    state.enemy.ability = "Bad Dreams";
    state.enemy.config.ability = "Bad Dreams";

    const input = integrationInput(state);

    input.speeds = {own: 90, enemy: 100};

    const result = evaluated(
        evaluateVolatileDamageIntegration(
            input,
            noOp
        )
    );

    close(probability(
        result.outcomes,
        outcome => outcome.state.own.currentHP === 97
    ), 0.33);

    close(probability(
        result.outcomes,
        outcome => outcome.state.own.currentHP === 59
    ), 0.67);
});

test("Bad Dreams source slower", () => {
    const state = board();

    state.enemy.ability = "Bad Dreams";
    state.enemy.config.ability = "Bad Dreams";

    const input = integrationInput(state);

    const result = evaluated(
        evaluateVolatileDamageIntegration(
            input,
            noOp
        )
    );

    close(probability(
        result.outcomes,
        outcome => outcome.state.own.currentHP === 116
    ), 0.33);

    close(probability(
        result.outcomes,
        outcome => outcome.state.own.currentHP === 59
    ), 0.67);
});

test("Trick Room reverses handler speed", () => {
    const state = board();

    state.enemy.ability = "Bad Dreams";
    state.enemy.config.ability = "Bad Dreams";

    const input = integrationInput(state);

    input.trickRoom = true;

    const result = evaluated(
        evaluateVolatileDamageIntegration(
            input,
            noOp
        )
    );

    close(probability(
        result.outcomes,
        outcome => outcome.state.own.currentHP === 97
    ), 0.33);

    close(probability(
        result.outcomes,
        outcome => outcome.state.own.currentHP === 59
    ), 0.67);
});

const invalidInputs = [
    ["speed evidence", input => {
        input.speedEvidenceConfirmed = false;
    }],
    ["metadata evidence", input => {
        input.handlerMetadataConfirmed = false;
    }],
    ["coverage evidence", input => {
        input.coverageConfirmed = false;
    }],
    ["missing volatile metadata", input => {
        input.volatileMetadata = {};
    }],
    ["extra volatile metadata", input => {
        input.volatileMetadata.unknown = {
            priority: 0,
            effectOrder: 0
        };
    }],
    ["missing ability metadata", input => {
        input.abilityMetadata = {};
    }],
    ["reserved damage handler", input => {
        addBase(
            input,
            collectVolatileDamageEvents(
                input.state
            ).events[0]
        );
    }],
    ["reserved ability handler", input => {
        addBase(
            input,
            collectAbilityResidualEvents(
                input.state
            ).events[0]
        );
    }],
    ["duplicate base handler", input => {
        addBase(input, weatherEvent());
        addBase(input, weatherEvent());
    }],
    ["invalid metadata", input => {
        const id = Object.keys(
            input.volatileMetadata
        )[0];

        input.volatileMetadata[id].extra = true;
    }],
    ["branch budget", input => {
        input.maxBranches = 1;
    }]
];

for (const [name, mutate] of invalidInputs) {
    test("reject " + name, () => {
        const input = integrationInput();

        mutate(input);

        held(evaluateVolatileDamageIntegration(
            input,
            noOp
        ));
    });
}

let deterministic = 0;

if (failed === 0) {
    for (let i = 0; i < 300; i++) {
        const state = board();

        setHP(
            state.own,
            1 + ((i * 37) % 154)
        );

        const input = integrationInput(state);

        input.trickRoom = i % 2 === 0;
        input.ownBench = i % 3;

        const first =
            evaluateVolatileDamageIntegration(
                input,
                noOp
            );

        const second =
            evaluateVolatileDamageIntegration(
                input,
                noOp
            );

        assert.deepEqual(first, second);
        assert.equal(first.status, "evaluated");

        deterministic++;
    }
}

console.log(
    "Integration core: " +
    passed + "/" + (passed + failed)
);

console.log(
    "Deterministic checks: " + deterministic + "/300"
);

console.log("Failures: " + failed);

process.exitCode =
    failed === 0 && deterministic === 300
        ? 0
        : 1;
