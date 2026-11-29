"use strict";

const assert = require("node:assert/strict");

const {
    Pokemon,
    Generations
} = require("@smogon/calc");

const {
    predictSelfFaintAction: evaluate
} = require("../src/gen4_self_faint_action");

const gen = Generations.get(4);

const IVS = {
    hp: 31,
    atk: 31,
    def: 31,
    spa: 31,
    spd: 31,
    spe: 31
};

const EVS = {
    hp: 0,
    atk: 0,
    def: 0,
    spa: 0,
    spd: 0,
    spe: 0
};

function pokemon(
    species,
    ability,
    options = {}
) {
    const config = {
        level: 50,
        nature: "Hardy",
        ability,
        item: "",
        ivs: {...IVS},
        evs: {...EVS},
        ...options
    };

    const p = new Pokemon(
        gen,
        species,
        config
    );

    config.curHP ??= p.maxHP();

    return {species, config};
}

function fixture(move) {
    return {
        own: pokemon(
            "Bronzong",
            "Levitate"
        ),

        enemy: pokemon(
            "Snorlax",
            "Immunity"
        ),

        move,

        canAct: true,
        targetProtected: false,
        hitChance: 1
    };
}

function near(a, b) {
    assert.ok(
        Number.isFinite(a) &&
        Number.isFinite(b) &&
        Math.abs(a - b) <= 1e-9,
        `${a} != ${b}`
    );
}

function verify(result, input) {
    assert.equal(
        result.status,
        "evaluated"
    );

    near(result.probabilitySum, 1);

    assert.equal(result.diagnosticOnly, true);
    assert.equal(result.executionAuthorized, false);
    assert.equal(result.formalEvidenceAuthorized, false);
    assert.equal(result.productionSelectionAuthorized, false);
    assert.equal(result.turnOutcomeCalculated, false);
    assert.equal(result.battleResultCalculated, false);

    for (const outcome of result.outcomes) {
        assert.ok(
            outcome.probability > 0 &&
            outcome.probability <= 1
        );

        assert.ok(
            outcome.ownHP >= 0 &&
            outcome.ownHP <=
                input.own.config.curHP
        );

        assert.ok(
            outcome.enemyHP >= 0 &&
            outcome.enemyHP <=
                input.enemy.config.curHP
        );

        if (outcome.selfFaintedByMove) {
            assert.equal(
                outcome.ownHP,
                0
            );

            assert.equal(
                outcome.faintOrder[0],
                "own"
            );
        }
    }
}

function checked(input) {
    const original =
        structuredClone(input);

    const result = evaluate(input);

    verify(result, input);

    assert.deepEqual(
        input,
        original
    );

    return result;
}

function allOutcomes(
    result,
    reason,
    ownHP,
    enemyHP
) {
    for (const outcome of result.outcomes) {
        assert.equal(
            outcome.reason,
            reason
        );

        assert.equal(
            outcome.ownHP,
            ownHP
        );

        assert.equal(
            outcome.enemyHP,
            enemyHP
        );
    }
}

console.log("=== REFERENCE DAMAGE RANGES ===");

const referenceRanges = [
    {
        species: "Snorlax",
        ability: "Immunity",
        explosion: [243, 287],
        selfDestruct: [195, 230]
    },
    {
        species: "Gengar",
        ability: "Levitate",
        explosion: [0, 0],
        selfDestruct: [0, 0]
    },
    {
        species: "Steelix",
        ability: "Rock Head",
        explosion: [47, 55],
        selfDestruct: [37, 44]
    },
    {
        species: "Golem",
        ability: "Rock Head",
        explosion: [68, 80],
        selfDestruct: [54, 64]
    },
    {
        species: "Quagsire",
        ability: "Water Absorb",
        explosion: [197, 232],
        selfDestruct: [158, 186]
    }
];

let referenceCount = 0;

for (const move of [
    "Explosion",
    "Self-Destruct"
]) {
    for (const target of referenceRanges) {
        const input = fixture(move);

        input.enemy = pokemon(
            target.species,
            target.ability
        );

        const result = checked(input);

        assert.deepEqual(
            result.rawDamageRange,
            move === "Explosion"
                ? target.explosion
                : target.selfDestruct
        );

        near(
            result.selfFaintChance,
            1
        );

        referenceCount++;
    }
}

console.log(
    "Reference damage ranges:",
    `${referenceCount}/10 PASS`
);

console.log("=== CONDITIONAL ACTION MECHANICS ===");

let mechanicsCount = 0;

for (const move of [
    "Explosion",
    "Self-Destruct"
]) {
    {
        const input = fixture(move);
        const result = checked(input);

        near(result.selfFaintChance, 1);

        near(
            result.enemyKOChance,
            move === "Explosion" ? 1 : 0
        );

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.enemy = pokemon(
            "Gengar",
            "Levitate"
        );

        const result = checked(input);

        allOutcomes(
            result,
            "immune_or_zero_damage",
            0,
            input.enemy.config.curHP
        );

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.enemy = pokemon(
            "Quagsire",
            "Damp"
        );

        const result = checked(input);

        allOutcomes(
            result,
            "blocked_damp",
            input.own.config.curHP,
            input.enemy.config.curHP
        );

        assert.equal(
            result.damageCalculated,
            false
        );

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.own.config.ability = "Damp";

        const result = checked(input);

        allOutcomes(
            result,
            "blocked_damp",
            input.own.config.curHP,
            input.enemy.config.curHP
        );

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.own.config.ability =
            "Mold Breaker";

        input.enemy = pokemon(
            "Quagsire",
            "Damp"
        );

        const result = checked(input);

        near(result.selfFaintChance, 1);
        assert.ok(result.damageCalculated);

        assert.ok(
            result.outcomes.every(
                outcome =>
                    outcome.enemyDamage > 0
            )
        );

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.targetProtected = true;

        const result = checked(input);

        allOutcomes(
            result,
            "protected",
            0,
            input.enemy.config.curHP
        );

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.enemy = pokemon(
            "Magikarp",
            "Swift Swim",
            {item: "Focus Sash"}
        );

        const result = checked(input);

        allOutcomes(
            result,
            "focus_sash_survival",
            0,
            1
        );

        assert.ok(
            result.outcomes.every(
                outcome =>
                    outcome.consumedEnemyItem ===
                    "Focus Sash"
            )
        );

        near(result.enemyKOChance, 0);

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.enemy = pokemon(
            "Magikarp",
            "Swift Swim",
            {
                item: "Focus Sash",
                curHP: 1
            }
        );

        const result = checked(input);

        near(result.enemyKOChance, 1);

        assert.ok(
            result.outcomes.every(
                outcome =>
                    outcome.consumedEnemyItem ===
                    null
            )
        );

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.own.config.curHP = 0;

        const result = checked(input);

        allOutcomes(
            result,
            "user_already_fainted",
            0,
            input.enemy.config.curHP
        );

        near(result.selfFaintChance, 0);

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.enemy.config.curHP = 0;

        const result = checked(input);

        allOutcomes(
            result,
            "no_target",
            input.own.config.curHP,
            0
        );

        near(result.selfFaintChance, 0);

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.canAct = false;

        const result = checked(input);

        allOutcomes(
            result,
            "action_prevented",
            input.own.config.curHP,
            input.enemy.config.curHP
        );

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.hitChance = 0;

        const result = checked(input);

        allOutcomes(
            result,
            "miss",
            0,
            input.enemy.config.curHP
        );

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.enemy.config.curHP = 1;
        input.hitChance = 0.35;

        const result = checked(input);

        near(
            result.selfFaintChance,
            1
        );

        near(
            result.enemyKOChance,
            0.35
        );

        const missProbability =
            result.outcomes
                .filter(outcome =>
                    outcome.reason === "miss"
                )
                .reduce(
                    (sum, outcome) =>
                        sum + outcome.probability,
                    0
                );

        near(missProbability, 0.65);

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.enemy.config.curHP = 1;

        const result = checked(input);

        near(result.enemyKOChance, 1);

        assert.ok(
            result.outcomes.every(
                outcome =>
                    JSON.stringify(
                        outcome.faintOrder
                    ) === JSON.stringify([
                        "own",
                        "enemy"
                    ])
            )
        );

        mechanicsCount++;
    }

    {
        const input = fixture(move);

        input.enemy.config.item =
            "Focus Band";

        input.enemy.config.curHP = 1;

        const original =
            structuredClone(input);

        const result = evaluate(input);

        assert.equal(
            result.status,
            "held"
        );

        assert.equal(
            result.reason,
            "focus_band_resolution_pending"
        );

        assert.equal(result.score, null);
        assert.deepEqual(result.outcomes, []);
        assert.equal(result.executionAuthorized, false);
        assert.equal(result.formalEvidenceAuthorized, false);
        assert.equal(result.productionSelectionAuthorized, false);

        assert.deepEqual(input, original);

        mechanicsCount++;
    }

    console.log(
        `${move}: 15/15 PASS`
    );
}

assert.equal(mechanicsCount, 30);

console.log(
    "Conditional mechanics:",
    "30/30 PASS"
);

console.log("=== INVALID INPUT REJECTION ===");

const mutations = [
    input => {
        input.move = "Earthquake";
    },
    input => {
        input.move = null;
    },
    input => {
        input.hitChance = -1;
    },
    input => {
        input.hitChance = 1.01;
    },
    input => {
        input.hitChance = NaN;
    },
    input => {
        input.hitChance = Infinity;
    },
    input => {
        delete input.canAct;
    },
    input => {
        input.targetProtected = "false";
    },
    input => {
        input.own.config.curHP = -1;
    },
    input => {
        input.enemy.config.curHP = 714;
    },
    input => {
        input.own.config.curHP = 0.5;
    },
    input => {
        input.own.config.level = 0;
    },
    input => {
        input.own.config.ability =
            "Invalid Ability";
    },
    input => {
        delete input.enemy.config.ability;
    },
    input => {
        delete input.enemy.config.item;
    },
    input => {
        input.enemy.config.item =
            "Invalid Item";
    },
    input => {
        input.own.config.ivs.atk = 32;
    },
    input => {
        input.own.config.evs.atk = 256;
    },
    input => {
        input.own.config.evs = {
            atk: 255,
            def: 255,
            spe: 1
        };
    },
    input => {
        input.own.config.boosts = {
            atk: 7
        };
    },
    input => {
        input.own.config.status =
            "unknown";
    },
    input => {
        input.ownRolls = [999];
    },
    input => {
        input.executionAuthorized = true;
    },
    input => {
        input.enemy.config.overrides = {};
    }
];

for (const mutate of mutations) {
    const input = fixture("Explosion");

    mutate(input);

    const original =
        structuredClone(input);

    assert.throws(
        () => evaluate(input)
    );

    assert.deepEqual(
        input,
        original
    );
}

console.log(
    "Invalid inputs:",
    `${mutations.length}/${mutations.length} PASS`
);

console.log("=== REPRODUCIBILITY ===");

const fixtures = [];

for (const move of [
    "Explosion",
    "Self-Destruct"
]) {
    for (const hitChance of [
        0,
        0.35,
        1
    ]) {
        const input = fixture(move);

        input.hitChance = hitChance;

        fixtures.push({
            input,
            original: structuredClone(input),
            result: checked(input)
        });
    }
}

let repetitions = 0;
const start = performance.now();

for (let i = 0; i < 100; i++) {
    for (const fixture of fixtures) {
        assert.deepEqual(
            evaluate(fixture.input),
            fixture.result
        );

        assert.deepEqual(
            fixture.input,
            fixture.original
        );

        repetitions++;
    }
}

const elapsed =
    performance.now() - start;

assert.equal(repetitions, 600);

console.log(
    "Deterministic evaluations:",
    `${repetitions}/${repetitions} PASS`
);

console.log(
    "Mean evaluation ms:",
    (elapsed / repetitions).toFixed(6)
);

console.log("Input preservation: PASS");
console.log("Diagnostic authorization: PASS");
console.log("GEN4 SELF-FAINT ACTION: PASS");
