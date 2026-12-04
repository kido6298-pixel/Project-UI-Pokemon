"use strict";

const assert = require("node:assert/strict");

const {
    evaluateConditionalAttackExchange: evaluate
} = require("../src/gen4_self_faint_attack_turn");

const {
    predictSelfFaintAction
} = require("../src/gen4_self_faint_action");

let passed = 0;

function test(name, fn) {
    fn();
    passed++;
    console.log("PASS: " + name);
}

function pokemon(species, hp = 100, item = "") {
    return {
        species,
        config: {
            level: 50,
            curHP: hp,
            item,
            ability: species === "Gengar"
                ? "Levitate"
                : "Clear Body",
            nature: "Hardy"
        }
    };
}

function input(firstChance = 1) {
    return {
        own: pokemon("Metagross"),
        enemy: pokemon("Metagross"),
        ownMove: "Explosion",
        enemyMove: "Meteor Mash",
        firstChance
    };
}

function outcome({
    ownHP = 100,
    enemyHP = 100,
    probability = 1,
    reason = "hit",
    faintOrder = [],
    consumedEnemyItem = null
} = {}) {
    return {
        ownHP,
        enemyHP,
        probability,
        reason,
        faintOrder,
        consumedEnemyItem
    };
}

function evaluated(...outcomes) {
    return {status: "evaluated", outcomes};
}

function near(actual, expected) {
    assert.ok(
        Math.abs(actual - expected) < 1e-9,
        `${actual} != ${expected}`
    );
}

test("First actor self-faints and removes target", () => {
    let calls = 0;

    const result = evaluate(input(), () => {
        calls++;
        return evaluated(outcome({
            ownHP: 0,
            enemyHP: 0,
            faintOrder: ["own", "enemy"]
        }));
    });

    assert.equal(calls, 1);
    assert.equal(result.bothKOChance, 1);
    assert.deepEqual(
        result.outcomes[0].faintOrder,
        ["own", "enemy"]
    );
    assert.equal(
        result.outcomes[0].actions[1].reason,
        "user_already_fainted"
    );
});

test("Surviving second actor has no target", () => {
    let calls = 0;

    const result = evaluate(input(), () => {
        calls++;
        return evaluated(outcome({
            ownHP: 0,
            enemyHP: 1,
            faintOrder: ["own"]
        }));
    });

    assert.equal(calls, 1);
    assert.equal(result.expectedEnemyHP, 1);
    assert.equal(
        result.outcomes[0].actions[1].reason,
        "no_target"
    );
});

test("Second actor receives updated HP", () => {
    const result = evaluate(input(), action => {
        if (action.side === "own") {
            return evaluated(outcome({enemyHP: 30}));
        }

        assert.equal(action.own.config.curHP, 30);
        assert.equal(action.enemy.config.curHP, 100);

        return evaluated(outcome({
            ownHP: 30,
            enemyHP: 40
        }));
    });

    assert.equal(result.expectedOwnHP, 40);
    assert.equal(result.expectedEnemyHP, 30);
});

test("Consumed item is removed before second action", () => {
    const data = input();
    data.enemy.config.item = "Focus Sash";

    const result = evaluate(data, action => {
        if (action.side === "own") {
            return evaluated(outcome({
                enemyHP: 1,
                consumedEnemyItem: "Focus Sash"
            }));
        }

        assert.equal(action.own.config.item, "");
        assert.equal(action.own.config.curHP, 1);

        return evaluated(outcome({ownHP: 1}));
    });

    assert.equal(result.outcomes[0].enemyItem, "");
    assert.deepEqual(
        result.outcomes[0].consumedItems,
        [{side: "enemy", item: "Focus Sash"}]
    );

    assert.equal(data.enemy.config.item, "Focus Sash");
});

test("Enemy-first faint order is mapped correctly", () => {
    const result = evaluate(input(0), () =>
        evaluated(outcome({
            ownHP: 0,
            enemyHP: 0,
            faintOrder: ["own", "enemy"]
        }))
    );

    assert.deepEqual(
        result.outcomes[0].faintOrder,
        ["enemy", "own"]
    );
});

test("Speed tie probability is preserved", () => {
    const result = evaluate(input(0.5), () =>
        evaluated(outcome({
            ownHP: 0,
            faintOrder: ["own"]
        }))
    );

    near(result.ownKOChance, 0.5);
    near(result.enemyKOChance, 0.5);
    near(result.probabilitySum, 1);
});

test("Conditional probabilities multiply", () => {
    const result = evaluate(input(), action => {
        if (action.side === "own") {
            return evaluated(
                outcome({
                    ownHP: 0,
                    faintOrder: ["own"],
                    probability: 0.25
                }),
                outcome({probability: 0.75})
            );
        }

        return evaluated(
            outcome({probability: 0.4}),
            outcome({
                enemyHP: 0,
                faintOrder: ["enemy"],
                probability: 0.6
            })
        );
    });

    near(result.ownKOChance, 0.7);
    near(result.probabilitySum, 1);
});

test("Unresolved branch holds the complete exchange", () => {
    const result = evaluate(input(), action => {
        if (action.side === "own") {
            return evaluated(
                outcome({
                    ownHP: 0,
                    faintOrder: ["own"],
                    probability: 0.5
                }),
                outcome({probability: 0.5})
            );
        }

        return {
            status: "held",
            reason: "unsupported_condition"
        };
    });

    assert.equal(result.status, "held");
    assert.equal(result.outcomes.length, 0);
    assert.equal(result.attackExchangeCalculated, false);
    assert.equal(result.score, null);
});

test("Branch budget prevents incomplete distribution", () => {
    const data = input();
    data.maxBranches = 1;

    const result = evaluate(data, () =>
        evaluated(
            outcome({probability: 0.5}),
            outcome({probability: 0.5})
        )
    );

    assert.equal(result.status, "held");
    assert.equal(
        result.reason,
        "exchange_branch_budget_exceeded"
    );
});

test("Input and resolver state are isolated", () => {
    const data = input();
    const before = structuredClone(data);

    evaluate(data, action => {
        action.own.config.item = "Modified";
        return evaluated(outcome());
    });

    assert.deepEqual(data, before);
});

test("Invalid probability distribution is rejected", () => {
    assert.throws(() => evaluate(input(), () =>
        evaluated(outcome({probability: 0.5}))
    ));
});

test("Invalid HP increase is rejected", () => {
    assert.throws(() => evaluate(input(), () =>
        evaluated(outcome({ownHP: 101}))
    ));
});

test("Invalid faint order is rejected", () => {
    assert.throws(() => evaluate(input(), () =>
        evaluated(outcome({ownHP: 0}))
    ));
});

test("Invalid consumed item is rejected", () => {
    assert.throws(() => evaluate(input(), () =>
        evaluated(outcome({
            consumedEnemyItem: "Focus Sash"
        }))
    ));
});

test("Invalid order probability is rejected", () => {
    assert.throws(() => evaluate(input(1.1), () =>
        evaluated(outcome())
    ));
});

test("Existing Explosion resolver integration", () => {
    const data = input();
    data.enemy = pokemon("Gengar");
    data.enemyMove = "Explosion";

    let calls = 0;

    const result = evaluate(data, action => {
        calls++;

        return predictSelfFaintAction({
            own: action.own,
            enemy: action.enemy,
            move: action.move,
            canAct: true,
            targetProtected: false,
            hitChance: 1
        });
    });

    assert.equal(result.status, "evaluated");
    assert.equal(result.ownKOChance, 1);
    assert.equal(result.enemyKOChance, 0);
    assert.equal(calls, 1);
});

test("Diagnostic authority remains disabled", () => {
    const result = evaluate(input(), () =>
        evaluated(outcome())
    );

    assert.equal(result.diagnosticOnly, true);
    assert.equal(result.executionAuthorized, false);
    assert.equal(result.formalEvidenceAuthorized, false);
    assert.equal(result.productionSelectionAuthorized, false);
    assert.equal(result.battleResultCalculated, false);
    assert.equal(result.residualCalculated, false);
    assert.equal(result.turnOutcomeCalculated, false);
});

test("Deterministic repeated evaluation", () => {
    const resolver = () => evaluated(
        outcome({probability: 0.25}),
        outcome({enemyHP: 70, probability: 0.75})
    );

    const data = input(0.5);

    // Use a state-aware resolver for subsequent actions.
    const stateResolver = action => evaluated(
        outcome({
            ownHP: action.own.config.curHP,
            enemyHP: action.enemy.config.curHP,
            probability: 0.25
        }),
        outcome({
            ownHP: action.own.config.curHP,
            enemyHP: Math.min(
                70, action.enemy.config.curHP
            ),
            probability: 0.75
        })
    );

    const reference = evaluate(data, stateResolver);

    for (let i = 0; i < 300; i++) {
        assert.deepEqual(
            evaluate(data, stateResolver),
            reference
        );
    }
});

assert.equal(passed, 18);

console.log("Exchange core tests: " + passed + "/18 PASS");
console.log("Deterministic repetitions: 300/300 PASS");
console.log("BI010-3-E-4-B-3-2 CORE: PASS");
