"use strict";

const assert = require("node:assert/strict");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

const {
    createRecoveryResidualEvents,
    resolveRecoveryResidualEvent
} = require("../src/gen4_residual_recovery_event");

const {
    createStatusResidualEvents,
    resolveStatusResidualEvent
} = require("../src/gen4_residual_status_event");

let passed = 0;

function test(name, fn) {
    fn();
    passed++;
    console.log("PASS " + name);
}

function pokemon(overrides = {}) {
    return {
        species: "Blastoise",
        currentHP: 100,
        maxHP: 154,
        ability: "Torrent",
        item: "",
        status: "",
        toxicCounter: 0,
        ...overrides
    };
}

function seed(overrides = {}) {
    return {
        leechseed: true,
        leechSeedSourceSide: "enemy",
        ...overrides
    };
}

function evaluate(
    own = {},
    enemy = {},
    options = {}
) {
    return evaluateResidualSchedule({
        own: pokemon(own),
        enemy: pokemon(enemy),
        field: { weather: "none" },
        ownBench: options.ownBench ?? 0,
        enemyBench: options.enemyBench ?? 0,
        schedule: options.schedule ??
            createRecoveryResidualEvents(
                options.order ?? ["own", "enemy"]
            )
    }, options.resolver ?? resolveRecoveryResidualEvent);
}

function outcome(result) {
    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 1);
    assert.equal(result.probabilitySum, 1);

    return result.outcomes[0];
}

function hp(result, own, enemy) {
    const value = outcome(result);

    assert.equal(value.state.own.currentHP, own);
    assert.equal(value.state.enemy.currentHP, enemy);

    return value;
}

function expectHeld(result) {
    assert.equal(result.status, "held");
    assert.equal(result.outcomes.length, 0);
}

test("event inventory and order", () => {
    const events = createRecoveryResidualEvents(
        ["enemy", "own"]
    );

    assert.equal(events.length, 6);

    assert.deepEqual(
        events.map(event => event.subOrder),
        [1, 1, 2, 2, 5, 5]
    );

    assert.deepEqual(
        events.map(event => event.side),
        ["enemy", "own", "enemy", "own", "enemy", "own"]
    );
});

test("invalid order rejected", () => {
    assert.throws(() =>
        createRecoveryResidualEvents(["own", "own"])
    );
});

test("no continuous effects", () => {
    hp(evaluate(), 100, 100);
});

test("Ingrain", () => {
    hp(evaluate({ ingrain: true }), 109, 100);
});

test("Aqua Ring", () => {
    hp(evaluate({ aquaring: true }), 109, 100);
});

test("Aqua Ring alias", () => {
    hp(evaluate({ aquaRing: true }), 109, 100);
});

test("volatile recovery representation", () => {
    hp(evaluate({
        volatiles: {
            ingrain: {},
            aquaring: {}
        }
    }), 118, 100);
});

test("Ingrain and Aqua Ring", () => {
    hp(evaluate({
        ingrain: true,
        aquaring: true
    }), 118, 100);
});

test("both sides recover", () => {
    hp(evaluate(
        { ingrain: true },
        { aquaring: true }
    ), 109, 109);
});

test("Big Root Ingrain", () => {
    hp(evaluate({
        ingrain: true,
        item: "Big Root"
    }), 111, 100);
});

test("Big Root Aqua Ring", () => {
    hp(evaluate({
        aquaring: true,
        item: "Big Root"
    }), 111, 100);
});

test("Big Root truncation", () => {
    hp(evaluate({
        currentHP: 30,
        maxHP: 80,
        ingrain: true,
        item: "Big Root"
    }), 36, 100);
});

test("Big Root remaining HP reference matrix", () => {
    for (let remaining = 1; remaining <= 19; remaining++) {
        const amount = Math.floor(remaining * 13 / 10);

        hp(evaluate(seed({
            currentHP: remaining
        }), {
            item: "Big Root"
        }), 0, 100 + amount);

        hp(evaluate(seed({
            currentHP: remaining,
            ability: "Liquid Ooze"
        }), {
            item: "Big Root"
        }), 0, 100 - amount);
    }
});

test("Heal Block Big Root Ingrain", () => {
    hp(evaluate({
        ingrain: true,
        healBlock: true,
        item: "Big Root"
    }), 111, 100);
});

test("Heal Block Big Root Aqua Ring", () => {
    hp(evaluate({
        aquaring: true,
        healBlock: true,
        item: "Big Root"
    }), 111, 100);
});

test("Heal Block Big Root Liquid Ooze", () => {
    hp(evaluate(seed({
        ability: "Liquid Ooze"
    }), {
        healBlock: true,
        item: "Big Root"
    }), 81, 100);
});

test("Heal Block Liquid Ooze full recipient", () => {
    hp(evaluate(seed({
        ability: "Liquid Ooze"
    }), {
        currentHP: 154,
        healBlock: true,
        item: "Big Root"
    }), 81, 154);
});

test("recovery capped at max HP", () => {
    hp(evaluate({
        currentHP: 150,
        ingrain: true,
        aquaring: true
    }), 154, 100);
});

test("Heal Block Ingrain", () => {
    hp(evaluate({
        ingrain: true,
        healBlock: true
    }), 109, 100);
});

test("Heal Block Aqua Ring", () => {
    hp(evaluate({
        aquaring: true,
        volatiles: { healblock: {} }
    }), 109, 100);
});

test("Klutz disables Big Root", () => {
    hp(evaluate({
        ability: "Klutz",
        ingrain: true,
        item: "Big Root"
    }), 109, 100);
});

test("Leech Seed baseline", () => {
    hp(evaluate(seed()), 81, 119);
});

test("Leech Seed opposite direction", () => {
    hp(evaluate({}, {
        leechseed: true,
        leechSeedSourceSide: "own"
    }), 119, 81);
});

test("Leech Seed volatile representation", () => {
    hp(evaluate({
        volatiles: {
            leechseed: {
                sourceSide: "enemy"
            }
        }
    }), 81, 119);
});

test("Leech Seed Big Root", () => {
    hp(evaluate(seed(), {
        item: "Big Root"
    }), 81, 124);
});

test("Big Root on seeded target has no bonus", () => {
    hp(evaluate(seed({
        item: "Big Root"
    })), 81, 119);
});

test("Leech Seed low remaining HP", () => {
    hp(evaluate(seed({
        currentHP: 5
    })), 0, 105);
});

test("Leech Seed low HP Big Root", () => {
    hp(evaluate(seed({
        currentHP: 5
    }), {
        item: "Big Root"
    }), 0, 106);
});

test("Leech Seed recipient HP cap", () => {
    hp(evaluate(seed(), {
        currentHP: 150
    }), 81, 154);
});

test("Leech Seed full HP recipient", () => {
    hp(evaluate(seed(), {
        currentHP: 154
    }), 81, 154);
});

test("Liquid Ooze", () => {
    hp(evaluate(seed({
        ability: "Liquid Ooze"
    })), 81, 81);
});

test("Liquid Ooze Big Root", () => {
    hp(evaluate(seed({
        ability: "Liquid Ooze"
    }), {
        item: "Big Root"
    }), 81, 76);
});

test("Magic Guard blocks seed damage", () => {
    hp(evaluate(seed({
        ability: "Magic Guard"
    })), 100, 100);
});

test("Magic Guard blocks Liquid Ooze damage", () => {
    hp(evaluate(seed({
        ability: "Liquid Ooze"
    }), {
        ability: "Magic Guard"
    }), 81, 100);
});

test("Heal Block prevents seed recovery", () => {
    hp(evaluate(seed(), {
        healBlock: true
    }), 81, 100);
});

test("Liquid Ooze and Heal Block prevents transfer", () => {
    hp(evaluate(seed({
        ability: "Liquid Ooze"
    }), {
        healBlock: true
    }), 81, 100);
});

test("fainted recipient receives no seed transfer", () => {
    hp(evaluate(seed(), {
        currentHP: 0
    }, {
        enemyBench: 1
    }), 100, 0);
});

test("seed final faint retains completed recovery", () => {
    const value = hp(evaluate(seed({
        currentHP: 1
    })), 0, 101);

    assert.equal(value.classification, "loss");
});

test("Liquid Ooze simultaneous final faint", () => {
    const value = hp(evaluate(seed({
        currentHP: 5,
        ability: "Liquid Ooze"
    }), {
        currentHP: 5
    }), 0, 0);

    assert.equal(value.classification, "draw");
});

test("Liquid Ooze double faint with reserves", () => {
    const value = hp(evaluate(seed({
        currentHP: 5,
        ability: "Liquid Ooze"
    }), {
        currentHP: 5
    }, {
        ownBench: 1,
        enemyBench: 1
    }), 0, 0);

    assert.equal(value.classification, "ongoing");

    assert.deepEqual(
        value.replacementRequired,
        { own: true, enemy: true }
    );
});

test("Ingrain before Leech Seed", () => {
    hp(evaluate(seed({
        currentHP: 10,
        ingrain: true
    })), 0, 119);
});

test("both recovery effects before Leech Seed", () => {
    hp(evaluate(seed({
        currentHP: 10,
        ingrain: true,
        aquaring: true
    })), 9, 119);
});

test("Leech Seed before burn", () => {
    const schedule = [
        ...createRecoveryResidualEvents(["own", "enemy"]),
        ...createStatusResidualEvents(["own", "enemy"])
    ];

    const resolver = input =>
        input.event.id.startsWith("status_residual_")
            ? resolveStatusResidualEvent(input)
            : resolveRecoveryResidualEvent(input);

    hp(evaluate(seed({
        status: "brn"
    }), {}, {
        schedule,
        resolver
    }), 62, 119);
});

test("unknown seed source held", () => {
    expectHeld(evaluate({
        leechseed: true
    }));
});

test("incorrect seed source held", () => {
    expectHeld(evaluate({
        leechseed: true,
        leechSeedSourceSide: "own"
    }));
});

test("unknown effect state held", () => {
    expectHeld(evaluate({
        ingrain: "unknown"
    }));
});

test("conflicting effect state held", () => {
    expectHeld(evaluate({
        ingrain: false,
        volatiles: { ingrain: {} }
    }));
});

test("unknown ability held", () => {
    expectHeld(evaluate(seed({
        ability: "unknown"
    })));
});

test("ability suppression held", () => {
    expectHeld(evaluate(seed({
        abilitySuppressed: true
    })));
});

test("item suppression held", () => {
    expectHeld(evaluate({
        ingrain: true,
        item: "Big Root",
        embargo: true
    }));
});

test("unsupported berry interaction held", () => {
    expectHeld(evaluate(seed({
        item: "Sitrus Berry"
    })));
});

test("HP synchronization", () => {
    const value = hp(evaluate({
        ingrain: true,
        config: { curHP: 100 }
    }), 109, 100);

    assert.equal(value.state.own.config.curHP, 109);
});

test("input immutability", () => {
    const own = seed({
        volatiles: { leechseed: true }
    });

    const before = structuredClone(own);

    evaluate(own);

    assert.deepEqual(own, before);
});

test("diagnostic authorization flags", () => {
    const result = evaluate(seed());

    assert.equal(result.diagnosticOnly, true);
    assert.equal(result.executionAuthorized, false);
    assert.equal(result.formalEvidenceAuthorized, false);
    assert.equal(result.productionSelectionAuthorized, false);
    assert.equal(result.turnOutcomeCalculated, false);
    assert.equal(result.battleResultCalculated, false);
});

const baseline = JSON.stringify(evaluate(seed(), {
    item: "Big Root"
}));

for (let index = 0; index < 300; index++) {
    assert.equal(
        JSON.stringify(evaluate(seed(), {
            item: "Big Root"
        })),
        baseline
    );
}

console.log("\n=== RECOVERY EVENT TEST SUMMARY ===");
console.log("Passed: " + passed);
console.log("Failed: 0");
console.log("Deterministic replay: 300/300 PASS");
console.log("Diagnostic implementation only");
console.log("Independent reference comparison: PENDING");
