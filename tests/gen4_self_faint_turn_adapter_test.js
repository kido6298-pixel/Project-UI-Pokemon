"use strict";

const assert = require("node:assert/strict");

const {
    predictSelfFaintAttackTurn: predict
} = require("../src/gen4_self_faint_turn_adapter");

const {
    Generations,
    Pokemon
} = require("@smogon/calc");

const gen = Generations.get(4);

let passed = 0;

function test(name, fn) {
    fn();
    passed++;
    console.log("PASS: " + name);
}

function pokemon(species, ability, item = "", hp) {
    const config = {
        level: 50,
        ability,
        item,
        nature: "Hardy"
    };

    config.curHP = hp ??
        new Pokemon(gen, species, config).maxHP();

    return {species, config};
}

function condition(overrides = {}) {
    return {
        canAct: true,
        targetProtected: false,
        hitChance: 1,
        ...overrides
    };
}

function input(ownMove = "Explosion",
               enemyMove = "Earthquake") {
    return {
        own: pokemon("Metagross", "Clear Body"),
        enemy: pokemon("Gengar", "Levitate"),
        ownMove,
        enemyMove,
        ownCondition: condition(),
        enemyCondition: condition()
    };
}

function near(actual, expected) {
    assert.ok(
        Math.abs(actual - expected) < 1e-9,
        `${actual} != ${expected}`
    );
}

function evaluated(result) {
    assert.equal(result.status, "evaluated");
    near(result.probabilitySum, 1);

    assert.ok(result.outcomes.length > 0);

    for (const outcome of result.outcomes) {
        assert.ok(outcome.ownHP >= 0);
        assert.ok(outcome.enemyHP >= 0);
        assert.ok(outcome.probability > 0);
    }

    return result;
}

test("Five move combinations", () => {
    for (const [ownMove, enemyMove, expected] of [
        ["Earthquake", "Explosion",
            "ordinary_vs_self_faint"],
        ["Explosion", "Earthquake",
            "self_faint_vs_ordinary"],
        ["Night Shade", "Explosion",
            "special_vs_self_faint"],
        ["Explosion", "Night Shade",
            "self_faint_vs_special"],
        ["Explosion", "Self-Destruct",
            "self_faint_vs_self_faint"]
    ]) {
        const result = evaluated(
            predict(input(ownMove, enemyMove))
        );

        assert.equal(
            result.attackCombination,
            expected
        );
    }
});

test("Ghost immunity still causes self-faint", () => {
    const data = input();
    data.trickRoom = true;

    const result = evaluated(predict(data));

    near(result.ownKOChance, 1);
    near(result.enemyKOChance, 0);

    for (const o of result.outcomes) {
        assert.equal(o.firstActor, "own");
        assert.equal(o.actions[1].reason, "no_target");
    }
});

test("Faster ordinary attack prevents Explosion", () => {
    const data = input("Explosion", "Earthquake");

    data.own.config.curHP = 1;

    const result = evaluated(predict(data));

    near(result.ownKOChance, 1);

    for (const o of result.outcomes) {
        assert.equal(o.firstActor, "enemy");
        assert.equal(
            o.actions[1].reason,
            "user_already_fainted"
        );
    }
});

test("Fixed damage precedes self-faint", () => {
    const data = input("Explosion", "Night Shade");

    const result = evaluated(predict(data));

    near(result.ownKOChance, 1);
    near(result.enemyKOChance, 0);

    for (const o of result.outcomes) {
        assert.equal(o.firstActor, "enemy");
        assert.equal(o.actions[0].reason, "hit");
    }
});

test("Fixed damage can prevent self-faint", () => {
    const data = input("Explosion", "Night Shade");

    data.own.config.curHP = 50;

    const result = evaluated(predict(data));

    near(result.ownKOChance, 1);

    for (const o of result.outcomes) {
        assert.equal(
            o.actions[1].reason,
            "user_already_fainted"
        );
    }
});

test("Focus Sash permits second action", () => {
    const data = input("Explosion", "Earthquake");

    data.own = pokemon(
        "Diglett",
        "Mold Breaker",
        "Focus Sash"
    );

    data.enemy = pokemon(
        "Metagross",
        "Clear Body",
        "Choice Band"
    );

    data.trickRoom = true;

    const result = evaluated(predict(data));

    for (const o of result.outcomes) {
        assert.equal(o.firstActor, "enemy");
        assert.equal(o.ownItem, "");
        assert.equal(o.actions[0].reason,
            "focus_sash_survival");
        assert.equal(o.actions[1].resolverInvoked, true);
        assert.equal(o.ownHP, 0);
    }
});

test("Self-faint consumes target Focus Sash", () => {
    const data = input("Explosion", "Earthquake");

    data.enemy = pokemon(
        "Diglett",
        "Rock Head",
        "Focus Sash"
    );

    data.trickRoom = true;

    const result = evaluated(predict(data));

    near(result.ownKOChance, 1);
    near(result.enemyKOChance, 0);

    for (const o of result.outcomes) {
        assert.equal(o.enemyHP, 1);
        assert.equal(o.enemyItem, "");
        assert.equal(o.actions[1].reason, "no_target");
    }
});

test("Damp prevents self-faint", () => {
    const data = input("Explosion", "Earthquake");

    data.enemy = pokemon("Quagsire", "Damp");

    data.enemyCondition = condition({canAct: false});

    const result = evaluated(predict(data));

    near(result.ownKOChance, 0);

    for (const o of result.outcomes) {
        assert.equal(o.actions[0].reason, "blocked_damp");
    }
});

test("Mold Breaker bypasses opposing Damp", () => {
    const data = input("Explosion", "Earthquake");

    data.own = pokemon("Metagross", "Mold Breaker");
    data.enemy = pokemon("Quagsire", "Damp");

    data.enemyCondition = condition({canAct: false});

    const result = evaluated(predict(data));

    near(result.ownKOChance, 1);
});

test("Protected target does not prevent self-faint", () => {
    const data = input();
    data.trickRoom = true;

    data.ownCondition = condition({
        targetProtected: true
    });

    const result = evaluated(predict(data));

    near(result.ownKOChance, 1);
    near(result.enemyKOChance, 0);

    assert.equal(
        result.outcomes[0].actions[0].reason,
        "protected"
    );
});

test("Miss does not prevent self-faint", () => {
    const data = input();
    data.trickRoom = true;

    data.ownCondition = condition({hitChance: 0});

    const result = evaluated(predict(data));

    near(result.ownKOChance, 1);
    near(result.enemyKOChance, 0);
});

test("Prevented action does not self-faint", () => {
    const data = input();

    data.ownCondition = condition({canAct: false});
    data.enemyCondition = condition({canAct: false});

    const result = evaluated(predict(data));

    near(result.ownKOChance, 0);
    near(result.enemyKOChance, 0);
});

test("Equal speed order distribution", () => {
    const data = input("Explosion", "Explosion");

    data.enemy = structuredClone(data.own);

    const result = evaluated(predict(data));

    near(result.order.firstChance, 0.5);

    near(
        result.outcomes
            .filter(o => o.firstActor === "own")
            .reduce((s, o) => s + o.probability, 0),
        0.5
    );
});

test("Gyro Ball adapter connection", () => {
    const data = input("Explosion", "Gyro Ball");

    data.enemy = pokemon("Bronzong", "Levitate");
    data.trickRoom = true;

    evaluated(predict(data));
});

test("Unsupported state-changing attack is held", () => {
    const result = predict(
        input("Explosion", "Close Combat")
    );

    assert.equal(result.status, "held");
    assert.equal(result.outcomes.length, 0);
});

test("Unsupported item is held", () => {
    const data = input();
    data.enemy.config.item = "Focus Band";

    const result = predict(data);

    assert.equal(result.status, "held");
    assert.equal(result.reason, "unsupported_item");
});

test("Unsupported status is held", () => {
    const data = input();
    data.own.config.status = "par";

    assert.equal(
        predict(data).status,
        "held"
    );
});

test("Unsupported ability is held", () => {
    const data = input();
    data.enemy.config.ability = "Static";

    assert.equal(
        predict(data).status,
        "held"
    );
});

test("No self-faint move is held", () => {
    assert.equal(
        predict(input("Earthquake", "Earthquake")).status,
        "held"
    );
});

test("External order override is rejected", () => {
    const data = input();
    data.firstChance = 1;

    assert.throws(() => predict(data));
});

test("External field override is rejected", () => {
    const data = input();
    data.field = {weather: "Rain"};

    assert.throws(() => predict(data));
});

test("Invalid HP is rejected", () => {
    const data = input();
    data.own.config.curHP = 714;

    assert.throws(() => predict(data));
});

test("Input immutability and diagnostic flags", () => {
    const data = input();
    const before = structuredClone(data);

    const result = evaluated(predict(data));

    assert.deepEqual(data, before);

    assert.equal(result.diagnosticOnly, true);
    assert.equal(result.executionAuthorized, false);
    assert.equal(result.formalEvidenceAuthorized, false);
    assert.equal(result.productionSelectionAuthorized, false);
    assert.equal(result.turnOutcomeCalculated, false);
    assert.equal(result.battleResultCalculated, false);
    assert.equal(result.residualCalculated, false);
});

test("Deterministic evaluation", () => {
    const data = input("Explosion", "Night Shade");
    const reference = evaluated(predict(data));

    for (let i = 0; i < 200; i++) {
        assert.deepEqual(predict(data), reference);
    }
});

assert.equal(passed, 24);

console.log("Adapter tests: 24/24 PASS");
console.log("Deterministic repetitions: 200/200 PASS");
console.log("BI010-3-E-4-B-3-3 ADAPTER: PASS");
