"use strict";

const assert = require("node:assert/strict");

const {
    Battle,
    Teams,
    Dex
} = require("pokemon-showdown");

const {
    Generations,
    Pokemon
} = require("@smogon/calc");

const {
    predictSelfFaintAttackTurn: predict
} = require("../src/gen4_self_faint_turn_adapter");

const {
    isSimpleAttack
} = require("../src/move_candidates");

const gen = Generations.get(4);
const dex = Dex.mod("gen4");

const TRIALS = 32;
const EPSILON = 1e-9;

function id(value) {
    return String(value ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

function pokemon(species, ability, move, options = {}) {
    const config = {
        level: 50,
        ability,
        item: options.item ?? "",
        nature: options.nature ?? "Hardy",
        ivs: {
            hp: 31, atk: 31, def: 31,
            spa: 31, spd: 31, spe: 31
        },
        evs: {
            hp: 0, atk: 0, def: 0,
            spa: 0, spd: 0, spe: 0,
            ...(options.evs ?? {})
        }
    };

    const calc = new Pokemon(gen, species, config);

    config.curHP = options.hp ?? calc.maxHP();

    return {
        species,
        config,
        move,
        maxHP: calc.maxHP()
    };
}

function setFor(p) {
    return {
        name: p.species,
        species: p.species,
        ability: p.config.ability,
        item: p.config.item,
        moves: [p.move],
        nature: p.config.nature,
        level: p.config.level,
        ivs: {...p.config.ivs},
        evs: {...p.config.evs}
    };
}

function adapterPokemon(p) {
    return {
        species: p.species,
        config: structuredClone(p.config)
    };
}

function condition() {
    return {
        canAct: true,
        targetProtected: false,
        hitChance: 1
    };
}

function prediction(scenario) {
    return predict({
        own: adapterPokemon(scenario.own),
        enemy: adapterPokemon(scenario.enemy),
        ownMove: scenario.own.move,
        enemyMove: scenario.enemy.move,
        ownCondition: condition(),
        enemyCondition: condition()
    });
}

const scenarios = [
    {
        name: "ordinary_first",
        combination: "ordinary_vs_self_faint",
        firstChance: 1,
        own: pokemon(
            "Metagross", "Clear Body", "Earthquake"
        ),
        enemy: pokemon(
            "Golem", "Rock Head", "Explosion"
        )
    },
    {
        name: "self_faint_first",
        combination: "self_faint_vs_ordinary",
        firstChance: 1,
        own: pokemon(
            "Metagross", "Clear Body", "Explosion"
        ),
        enemy: pokemon(
            "Bronzong", "Levitate", "Earthquake"
        )
    },
    {
        name: "fixed_damage_first",
        combination: "special_vs_self_faint",
        firstChance: 1,
        own: pokemon(
            "Gengar", "Levitate", "Night Shade"
        ),
        enemy: pokemon(
            "Metagross", "Clear Body", "Explosion"
        )
    },
    {
        name: "self_faint_vs_fixed_damage",
        combination: "self_faint_vs_special",
        firstChance: 1,
        own: pokemon(
            "Metagross", "Clear Body", "Explosion"
        ),
        enemy: pokemon(
            "Dusclops", "Pressure", "Night Shade"
        )
    },
    {
        name: "self_faint_vs_self_faint",
        combination: "self_faint_vs_self_faint",
        firstChance: 1,
        own: pokemon(
            "Metagross", "Clear Body", "Explosion"
        ),
        enemy: pokemon(
            "Bronzong", "Levitate", "Explosion"
        )
    },
    {
        name: "ghost_immunity",
        combination: "self_faint_vs_special",
        firstChance: 1,
        own: pokemon(
            "Metagross", "Clear Body", "Explosion",
            {
                evs: {spe: 252},
                nature: "Jolly"
            }
        ),
        enemy: pokemon(
            "Dusclops", "Pressure", "Night Shade"
        )
    },
    {
        name: "target_focus_sash",
        combination: "self_faint_vs_ordinary",
        firstChance: 1,
        own: pokemon(
            "Metagross", "Clear Body", "Explosion",
            {
                item: "Choice Band",
                evs: {atk: 252, spe: 252},
                nature: "Adamant"
            }
        ),
        enemy: pokemon(
            "Geodude", "Rock Head", "Earthquake",
            {item: "Focus Sash"}
        )
    },
    {
        name: "focus_sash_then_explosion",
        combination: "self_faint_vs_ordinary",
        firstChance: 0,
        own: pokemon(
            "Geodude", "Rock Head", "Explosion",
            {item: "Focus Sash"}
        ),
        enemy: pokemon(
            "Metagross", "Clear Body", "Earthquake",
            {
                item: "Choice Band",
                evs: {atk: 252},
                nature: "Adamant"
            }
        )
    },
    {
        name: "damp",
        combination: "self_faint_vs_ordinary",
        firstChance: 1,
        own: pokemon(
            "Metagross", "Clear Body", "Explosion"
        ),
        enemy: pokemon(
            "Quagsire", "Damp", "Earthquake"
        )
    },
    {
        name: "speed_tie",
        combination: "self_faint_vs_self_faint",
        firstChance: 0.5,
        own: pokemon(
            "Metagross", "Clear Body", "Explosion"
        ),
        enemy: pokemon(
            "Metagross", "Clear Body", "Explosion"
        )
    }
];

function snapshot(p) {
    return {
        hp: p.hp,
        item: id(p.item),
        fainted: p.fainted
    };
}

function runReference(scenario, seed) {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed,
        send() {}
    });

    try {
        battle.setPlayer("p1", {
            name: "Own",
            team: Teams.pack([
                setFor(scenario.own)
            ])
        });

        battle.setPlayer("p2", {
            name: "Enemy",
            team: Teams.pack([
                setFor(scenario.enemy)
            ])
        });

        if (battle.requestState === "teampreview") {
            battle.makeChoices("team 1", "team 1");
        }

        const own = battle.p1.active[0];
        const enemy = battle.p2.active[0];

        assert.ok(own && enemy);

        for (const [actual, expected] of [
            [own, scenario.own],
            [enemy, scenario.enemy]
        ]) {
            assert.equal(
                actual.maxhp,
                expected.maxHP
            );

            assert.equal(
                id(actual.ability),
                id(expected.config.ability)
            );

            assert.equal(
                id(actual.item),
                id(expected.config.item)
            );

            assert.equal(
                actual.level,
                expected.config.level
            );

            actual.hp = expected.config.curHP;
        }

        const start = battle.log.length;

        battle.makeChoices("move 1", "move 1");

        const log = battle.log.slice(start);

        const moves = log
            .filter(line => line.startsWith("|move|"))
            .map(line =>
                line.split("|")[2].startsWith("p1")
                    ? "own"
                    : "enemy"
            );

        const faintOrder = log
            .filter(line => line.startsWith("|faint|"))
            .map(line =>
                line.split("|")[2].startsWith("p1")
                    ? "own"
                    : "enemy"
            );

        return {
            own: snapshot(own),
            enemy: snapshot(enemy),
            critical: log.some(
                line => line.startsWith("|-crit|")
            ),
            firstActor: moves[0] ?? null,
            moves,
            faintOrder,
            log
        };
    }
    finally {
        if (typeof battle.destroy === "function") {
            battle.destroy();
        }
    }
}

function sameArray(a, b) {
    return JSON.stringify(a) === JSON.stringify(b);
}

function matchingOutcomes(predicted, observed) {
    return predicted.outcomes.filter(outcome => {
        const executedActors = outcome.actions
            .filter(action => action.resolverInvoked)
            .map(action => action.side);

        return (
            outcome.probability > 0 &&
            outcome.ownHP === observed.own.hp &&
            outcome.enemyHP === observed.enemy.hp &&
            id(outcome.ownItem) === observed.own.item &&
            id(outcome.enemyItem) === observed.enemy.item &&
            outcome.firstActor === observed.firstActor &&
            sameArray(
                outcome.faintOrder,
                observed.faintOrder
            ) &&
            sameArray(
                executedActors,
                observed.moves
            )
        );
    });
}

console.log("=== UNSUPPORTED MOVE GUARD ===");

const brickBreak = dex.moves.get("Brick Break");

assert.equal(isSimpleAttack(brickBreak), true);
assert.equal(typeof brickBreak.onTryHit, "function");

const unsupported = prediction({
    own: pokemon(
        "Metagross", "Clear Body", "Brick Break"
    ),
    enemy: pokemon(
        "Bronzong", "Levitate", "Self-Destruct"
    )
});

assert.equal(unsupported.status, "held");
assert.equal(unsupported.reason, "unsupported_move");
assert.equal(unsupported.outcomes.length, 0);
assert.equal(unsupported.score, null);

console.log("Brick Break guard: PASS");

console.log("=== REFERENCE EXCHANGE MATRIX ===");

const totals = {
    battles: 0,
    compared: 0,
    matched: 0,
    mismatched: 0,
    criticalExcluded: 0,
    secondExecuted: 0,
    secondPrevented: 0,
    sashConsumed: 0,
    dampBlocked: 0
};

const combinations = new Set();

let completedScenarios = 0;
let deterministicChecks = 0;

for (let s = 0; s < scenarios.length; s++) {
    const scenario = scenarios[s];

    const predicted = prediction(scenario);

    assert.equal(
        predicted.status,
        "evaluated",
        scenario.name
    );

    assert.equal(
        predicted.attackCombination,
        scenario.combination
    );

    assert.equal(
        predicted.order.firstChance,
        scenario.firstChance
    );

    assert.ok(
        Math.abs(predicted.probabilitySum - 1) <
            EPSILON
    );

    assert.equal(predicted.diagnosticOnly, true);
    assert.equal(predicted.executionAuthorized, false);
    assert.equal(predicted.formalEvidenceAuthorized, false);
    assert.equal(predicted.productionSelectionAuthorized, false);
    assert.equal(predicted.battleResultCalculated, false);

    combinations.add(predicted.attackCombination);

    for (let i = 0; i < 20; i++) {
        assert.deepEqual(
            prediction(scenario),
            predicted
        );

        deterministicChecks++;
    }

    const local = {
        scenario: scenario.name,
        combination: predicted.attackCombination,
        battles: 0,
        compared: 0,
        matched: 0,
        mismatched: 0,
        criticalExcluded: 0,
        ownFirst: 0,
        enemyFirst: 0,
        secondExecuted: 0,
        secondPrevented: 0,
        sashConsumed: 0,
        dampBlocked: 0
    };

    for (let trial = 0; trial < TRIALS; trial++) {
        const seed = [
            1000 + s,
            2000 + trial,
            3000 + s * TRIALS + trial,
            4000 + trial
        ];

        const observed = runReference(
            scenario,
            seed
        );

        local.battles++;
        totals.battles++;

        if (observed.critical) {
            local.criticalExcluded++;
            totals.criticalExcluded++;
            continue;
        }

        local.compared++;
        totals.compared++;

        if (observed.firstActor === "own") {
            local.ownFirst++;
        }

        if (observed.firstActor === "enemy") {
            local.enemyFirst++;
        }

        if (observed.moves.length === 2) {
            local.secondExecuted++;
            totals.secondExecuted++;
        } else {
            local.secondPrevented++;
            totals.secondPrevented++;
        }

        const sashConsumed =
            (
                id(scenario.own.config.item) === "focussash" &&
                observed.own.item === ""
            ) ||
            (
                id(scenario.enemy.config.item) === "focussash" &&
                observed.enemy.item === ""
            );

        if (sashConsumed) {
            local.sashConsumed++;
            totals.sashConsumed++;
        }

        const matches = matchingOutcomes(
            predicted,
            observed
        );

        if (matches.length > 0) {
            local.matched++;
            totals.matched++;

            if (scenario.name === "damp" &&
                matches.some(outcome =>
                    outcome.actions.some(action =>
                        action.reason === "blocked_damp"
                    )
                )) {
                local.dampBlocked++;
                totals.dampBlocked++;
            }
        } else {
            local.mismatched++;
            totals.mismatched++;

            console.log(JSON.stringify({
                status: "mismatch",
                scenario: scenario.name,
                trial,
                seed,
                observed,
                predicted: predicted.outcomes
            }, null, 2));
        }
    }

    console.log(JSON.stringify(local));

    assert.equal(local.battles, TRIALS);
    assert.ok(local.compared > 0);
    assert.equal(local.mismatched, 0);
    assert.equal(local.matched, local.compared);

    if (scenario.name === "ordinary_first") {
        assert.ok(local.secondExecuted > 0);
    }

    if (scenario.name === "ghost_immunity") {
        assert.equal(
            local.secondPrevented,
            local.compared
        );
    }

    if (scenario.name === "target_focus_sash" ||
        scenario.name === "focus_sash_then_explosion") {
        assert.ok(
            local.sashConsumed > 0,
            "Focus Sash coverage missing"
        );
    }

    if (scenario.name === "damp") {
        assert.equal(
            local.dampBlocked,
            local.compared
        );
    }

    if (scenario.name === "speed_tie") {
        assert.ok(local.ownFirst > 0);
        assert.ok(local.enemyFirst > 0);
    }

    completedScenarios++;
}

assert.equal(completedScenarios, 10);
assert.equal(combinations.size, 5);
assert.equal(totals.battles, 320);
assert.equal(totals.matched, totals.compared);
assert.equal(totals.mismatched, 0);

assert.equal(
    totals.compared + totals.criticalExcluded,
    totals.battles
);

assert.ok(totals.secondExecuted > 0);
assert.ok(totals.secondPrevented > 0);
assert.ok(totals.sashConsumed > 0);
assert.ok(totals.dampBlocked > 0);
assert.equal(deterministicChecks, 200);

console.log("=== REFERENCE SUMMARY ===");

console.log(
    "Scenarios: " +
    completedScenarios + "/10"
);

console.log(
    "Attack combinations: " +
    combinations.size + "/5"
);

console.log(
    "Reference battles: " +
    totals.battles + "/320"
);

console.log(
    "Matched noncritical comparisons: " +
    totals.matched + "/" + totals.compared
);

console.log(
    "Critical excluded: " +
    totals.criticalExcluded
);

console.log(
    "Mismatched: " +
    totals.mismatched
);

console.log(
    "Second action executed: " +
    totals.secondExecuted
);

console.log(
    "Second action prevented: " +
    totals.secondPrevented
);

console.log(
    "Focus Sash consumption observed: " +
    totals.sashConsumed
);

console.log(
    "Damp blocked comparisons: " +
    totals.dampBlocked
);

console.log(
    "Deterministic checks: " +
    deterministicChecks + "/200"
);

console.log("REFERENCE EXCHANGE REGRESSION: PASS");
