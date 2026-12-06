"use strict";

const assert = require("node:assert/strict");
const { Battle, Teams } = require("pokemon-showdown");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

const {
    createRecoveryResidualEvents,
    resolveRecoveryResidualEvent
} = require("../src/gen4_residual_recovery_event");

const {
    createWeatherResidualEvent,
    resolveWeatherResidualEvent
} = require("../src/gen4_residual_weather_event");

const {
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
} = require("../src/gen4_residual_item_event");

const {
    createStatusResidualEvents,
    resolveStatusResidualEvent
} = require("../src/gen4_residual_status_event");

const id = value => String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

const scenarios = [];

function add(name, own = {}, enemy = {}, options = {}) {
    scenarios.push({
        name,
        own,
        enemy,
        ownBench: options.ownBench ?? 0,
        enemyBench: options.enemyBench ?? 0,
        weather: options.weather ?? "none",
        expectedHeld: options.expectedHeld ?? false
    });
}

add("baseline");

add("ingrain", { ingrain: true });
add("aqua_ring", { aquaring: true });

add("both_recovery_effects", {
    ingrain: true,
    aquaring: true
});

add("both_sides_recover",
    { ingrain: true },
    { aquaring: true }
);

add("ingrain_big_root", {
    ingrain: true,
    item: "Big Root"
});

add("aqua_ring_big_root", {
    aquaring: true,
    item: "Big Root"
});

add("both_effects_big_root", {
    ingrain: true,
    aquaring: true,
    item: "Big Root"
});

add("recovery_cap", {
    hp: 150,
    ingrain: true,
    aquaring: true
});

add("heal_block_ingrain", {
    ingrain: true,
    healblock: true
});

add("heal_block_aqua_ring", {
    aquaring: true,
    healblock: true
});

add("klutz_big_root", {
    ability: "Klutz",
    ingrain: true,
    item: "Big Root"
});

add("seed_baseline", { leechseed: true });

add("seed_reverse", {}, {
    leechseed: true
});

add("seed_big_root",
    { leechseed: true },
    { item: "Big Root" }
);

add("seed_target_big_root", {
    leechseed: true,
    item: "Big Root"
});

add("seed_full_recipient",
    { leechseed: true },
    { hp: 154 }
);

add("seed_recovery_cap",
    { leechseed: true },
    { hp: 150 }
);

for (const hp of [1, 2, 3, 4, 5, 10, 15, 16, 18, 19]) {
    add("seed_low_hp_" + hp,
        { hp, leechseed: true },
        { item: "Big Root" }
    );
}

add("seed_magic_guard", {
    leechseed: true,
    ability: "Magic Guard"
});

add("seed_liquid_ooze", {
    leechseed: true,
    ability: "Liquid Ooze"
});

add("seed_liquid_ooze_big_root",
    {
        leechseed: true,
        ability: "Liquid Ooze"
    },
    { item: "Big Root" }
);

add("seed_liquid_ooze_recipient_magic_guard",
    {
        leechseed: true,
        ability: "Liquid Ooze"
    },
    { ability: "Magic Guard" }
);

add("seed_heal_block",
    { leechseed: true },
    { healblock: true }
);

add("seed_liquid_ooze_heal_block",
    {
        leechseed: true,
        ability: "Liquid Ooze"
    },
    { healblock: true },
    { expectedHeld: false }
);

add("seed_liquid_ooze_full_recipient",
    {
        leechseed: true,
        ability: "Liquid Ooze"
    },
    { hp: 154 }
);

add("seed_both_sides",
    { leechseed: true },
    { leechseed: true }
);

add("seed_both_sides_low_hp",
    { hp: 5, leechseed: true },
    { hp: 5, leechseed: true }
);

for (const ownBench of [0, 1, 2]) {
    for (const enemyBench of [0, 1, 2]) {
        add(
            "liquid_ooze_double_faint_" +
                ownBench + "_" + enemyBench,
            {
                hp: 5,
                leechseed: true,
                ability: "Liquid Ooze"
            },
            { hp: 5 },
            { ownBench, enemyBench }
        );
    }
}

add("ingrain_before_seed", {
    hp: 10,
    ingrain: true,
    leechseed: true
});

add("both_recovery_before_seed", {
    hp: 10,
    ingrain: true,
    aquaring: true,
    leechseed: true
});

add("leftovers_before_seed", {
    hp: 11,
    item: "Leftovers",
    leechseed: true
});

add("seed_before_burn", {
    leechseed: true,
    status: "brn"
});

add("seed_before_toxic", {
    leechseed: true,
    status: "tox"
});

add("weather_before_recovery",
    {
        hp: 9,
        ingrain: true,
        aquaring: true
    },
    {},
    { weather: "sandstorm" }
);

add("weather_faints_seed_recipient",
    { leechseed: true },
    { hp: 5 },
    {
        weather: "sandstorm",
        enemyBench: 1
    }
);

add("combined_recovery_item_seed_burn_weather",
    {
        hp: 100,
        ingrain: true,
        aquaring: true,
        leechseed: true,
        item: "Leftovers",
        status: "brn"
    },
    { hp: 50 },
    { weather: "sandstorm" }
);

add("combined_recovery_item_seed_toxic_weather",
    {
        hp: 100,
        ingrain: true,
        aquaring: true,
        leechseed: true,
        item: "Leftovers",
        status: "tox"
    },
    { hp: 50 },
    { weather: "hail" }
);

function makeSet(config = {}) {
    return {
        species: config.species ?? "Blastoise",
        name: config.species ?? "Blastoise",
        ability: config.ability ?? "Torrent",
        item: config.item ?? "",
        level: 50,
        nature: "Hardy",
        moves: ["Splash"],
        evs: {
            hp: 0, atk: 0, def: 0,
            spa: 0, spd: 0, spe: 0
        },
        ivs: {
            hp: 31, atk: 31, def: 31,
            spa: 31, spd: 31, spe: 31
        }
    };
}

function makeTeam(config, reserves) {
    const team = [makeSet(config)];

    for (let i = 0; i < reserves; i++) {
        team.push(makeSet({
            species: "Magikarp",
            ability: "Swift Swim"
        }));
    }

    return Teams.pack(team);
}

function applyState(pokemon, config, opponent) {
    pokemon.hp = config.hp ?? 100;

    assert.ok(pokemon.hp > 0);
    assert.ok(pokemon.hp <= pokemon.maxhp);

    assert.equal(
        id(pokemon.ability),
        id(config.ability ?? "Torrent"),
        "Unexpected effective ability"
    );

    assert.equal(
        id(pokemon.item),
        id(config.item ?? ""),
        "Unexpected held item"
    );

    if (config.status) {
        assert.ok(pokemon.setStatus(config.status));

        if (config.status === "tox") {
            pokemon.statusState.stage = 2;
        }
    }

    for (const effect of [
        "ingrain",
        "aquaring",
        "healblock",
        "leechseed"
    ]) {
        if (!config[effect]) continue;

        const source =
            effect === "leechseed" ||
            effect === "healblock"
                ? opponent
                : pokemon;

        const added = pokemon.addVolatile(
            effect,
            source
        );

        assert.ok(
            added,
            "Failed to apply " + effect
        );

        assert.ok(pokemon.volatiles[effect]);
    }
}

function snapshot(pokemon, side) {
    const volatiles = {};

    for (const effect of [
        "ingrain",
        "aquaring",
        "healblock",
        "leechseed"
    ]) {
        if (!pokemon.volatiles[effect]) continue;

        volatiles[effect] = {};

        if (effect === "leechseed") {
            volatiles[effect].sourceSide =
                side === "own" ? "enemy" : "own";
        }
    }

    return {
        species: pokemon.species.name,
        currentHP: pokemon.hp,
        maxHP: pokemon.maxhp,
        types: [...pokemon.getTypes()],
        ability: id(pokemon.ability),
        item: id(pokemon.item),
        status: pokemon.status || "",
        toxicCounter:
            pokemon.status === "tox"
                ? pokemon.statusState.stage ?? 0
                : 0,
        fainted: pokemon.hp === 0,
        volatiles
    };
}

function normalized(pokemon) {
    return {
        hp: pokemon.currentHP,
        item: id(pokemon.item),
        status: pokemon.currentHP === 0
            ? "fnt"
            : pokemon.status || "",
        toxicCounter:
            pokemon.currentHP > 0 &&
            pokemon.status === "tox"
                ? pokemon.toxicCounter
                : 0
    };
}

function scheduleFor(order) {
    return [
        createWeatherResidualEvent(),
        ...createRecoveryResidualEvents(order),
        ...createHeldItemResidualEvents(order),
        ...createStatusResidualEvents(order)
    ].sort((a, b) =>
        a.order - b.order ||
        a.subOrder - b.subOrder
    );
}

function resolveEvent(input) {
    const event = input.event;

    if (event.id === "weather_residual") {
        return resolveWeatherResidualEvent(input);
    }

    if (event.id.startsWith("held_item_residual_")) {
        return resolveHeldItemResidualEvent(input);
    }

    if (event.id.startsWith("status_residual_")) {
        return resolveStatusResidualEvent(input);
    }

    return resolveRecoveryResidualEvent(input);
}

function actualClassification(battle) {
    if (!battle.ended) return "ongoing";
    if (battle.winner === "Own") return "win";
    if (battle.winner === "Enemy") return "loss";
    if (!battle.winner) return "draw";

    throw new Error(
        "Unexpected winner: " + battle.winner
    );
}

function needsReplacement(side, battle) {
    if (battle.ended) return false;

    const request = side.activeRequest;

    return Array.isArray(request?.forceSwitch) &&
        request.forceSwitch.some(Boolean);
}

function predictedSnapshot(outcome) {
    return {
        own: normalized(outcome.state.own),
        enemy: normalized(outcome.state.enemy),
        classification: outcome.classification,
        replacementRequired:
            outcome.replacementRequired
    };
}

function same(a, b) {
    try {
        assert.deepEqual(a, b);
        return true;
    } catch {
        return false;
    }
}

function compare(scenario, index, trial) {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed: [
            1100 + index,
            2200 + trial,
            3300 + index * 8 + trial,
            4400 + trial
        ],
        send() {}
    });

    try {
        battle.setPlayer("p1", {
            name: "Own",
            team: makeTeam(
                scenario.own,
                scenario.ownBench
            )
        });

        battle.setPlayer("p2", {
            name: "Enemy",
            team: makeTeam(
                scenario.enemy,
                scenario.enemyBench
            )
        });

        if (battle.requestState === "teampreview") {
            battle.makeChoices("team 1", "team 1");
        }

        const own = battle.p1.active[0];
        const enemy = battle.p2.active[0];

        assert.ok(own && enemy);

        applyState(own, scenario.own, enemy);
        applyState(enemy, scenario.enemy, own);

        if (scenario.weather !== "none") {
            assert.ok(
                battle.field.setWeather(
                    scenario.weather,
                    own
                )
            );
        }

        const input = {
            own: snapshot(own, "own"),
            enemy: snapshot(enemy, "enemy"),
            field: { weather: scenario.weather },
            ownBench: scenario.ownBench,
            enemyBench: scenario.enemyBench
        };

        const ownSpeed = own.getActionSpeed();
        const enemySpeed = enemy.getActionSpeed();

        const orders = ownSpeed === enemySpeed
            ? [
                ["own", "enemy"],
                ["enemy", "own"]
            ]
            : [
                ownSpeed > enemySpeed
                    ? ["own", "enemy"]
                    : ["enemy", "own"]
            ];

        const predictions = orders.map(order =>
            evaluateResidualSchedule({
                ...structuredClone(input),
                schedule: scheduleFor(order)
            }, resolveEvent)
        );

        const start = battle.log.length;

        battle.makeChoices("move 1", "move 1");

        const actual = {
            own: normalized(snapshot(own, "own")),
            enemy: normalized(snapshot(enemy, "enemy")),
            classification: actualClassification(battle),
            replacementRequired: {
                own: needsReplacement(battle.p1, battle),
                enemy: needsReplacement(battle.p2, battle)
            }
        };

        const candidates = predictions
            .filter(result =>
                result.status === "evaluated"
            )
            .flatMap(result =>
                result.outcomes.map(predictedSnapshot)
            );

        const heldReasons = predictions
            .filter(result =>
                result.status !== "evaluated"
            )
            .map(result => result.reason);

        const matched = candidates.some(candidate =>
            same(candidate, actual)
        );

        const status = matched
            ? "MATCH"
            : candidates.length === 0
                ? scenario.expectedHeld
                    ? "EXPECTED_HELD"
                    : "UNEXPECTED_HELD"
                : "MISMATCH";

        return {
            name: scenario.name,
            trial,
            status,
            ownSpeed,
            enemySpeed,
            actual,
            candidates,
            heldReasons,
            events: battle.log.slice(start).filter(line =>
                /^\|(?:-damage|-heal|-status|-activate|faint|win|tie|-end)\|/
                    .test(line)
            )
        };

    } finally {
        battle.destroy();
    }
}

const totals = {
    MATCH: 0,
    EXPECTED_HELD: 0,
    UNEXPECTED_HELD: 0,
    MISMATCH: 0,
    ERROR: 0
};

const trials = 8;

for (let index = 0; index < scenarios.length; index++) {
    const scenario = scenarios[index];

    const counts = {
        MATCH: 0,
        EXPECTED_HELD: 0,
        UNEXPECTED_HELD: 0,
        MISMATCH: 0,
        ERROR: 0
    };

    let firstObservation = null;

    for (let trial = 0; trial < trials; trial++) {
        try {
            const result = compare(
                scenario,
                index,
                trial
            );

            totals[result.status]++;
            counts[result.status]++;

            if (firstObservation === null) {
                firstObservation = result;
            }

            if (
                result.status === "MISMATCH" ||
                result.status === "UNEXPECTED_HELD"
            ) {
                console.log(
                    "DIFFERENCE " +
                    JSON.stringify(result)
                );
            }

        } catch (error) {
            totals.ERROR++;
            counts.ERROR++;

            console.log("ERROR " + JSON.stringify({
                scenario: scenario.name,
                trial,
                message: error.message,
                stack: error.stack
            }));
        }
    }

    console.log("SCENARIO " + JSON.stringify({
        name: scenario.name,
        counts
    }));

    if (firstObservation) {
        console.log(
            "OBSERVATION " +
            JSON.stringify(firstObservation)
        );
    }
}

const total = Object.values(totals)
    .reduce((sum, value) => sum + value, 0);

assert.equal(total, scenarios.length * trials);

console.log("\n=== RECOVERY REFERENCE SUMMARY ===");
console.log("Scenarios: " + scenarios.length);
console.log("Trials per scenario: " + trials);
console.log("Total battles: " + total);
console.log("Matched: " + totals.MATCH);
console.log("Expected held: " + totals.EXPECTED_HELD);
console.log("Unexpected held: " + totals.UNEXPECTED_HELD);
console.log("Mismatches: " + totals.MISMATCH);
console.log("Runtime errors: " + totals.ERROR);
console.log("All outcomes accounted for: PASS");

console.log(
    "Reference agreement: " +
    (
        totals.MATCH === 440 &&
        totals.EXPECTED_HELD === 0 &&
        totals.MISMATCH === 0 &&
        totals.UNEXPECTED_HELD === 0 &&
        totals.ERROR === 0
            ? "PASS"
            : "REVIEW REQUIRED"
    )
);

console.log("Probability calibration: NOT VALIDATED");
console.log("Independent cartridge validation: NOT COMPLETED");
console.log("Source modification: NONE");

assert.equal(
    scenarios.length,
    55,
    "Reference scenario inventory changed"
);

assert.equal(
    new Set(scenarios.map(scenario => scenario.name)).size,
    55,
    "Duplicate reference scenario"
);

assert.equal(trials, 8);
assert.equal(total, 440);

assert.ok(
    scenarios.every(scenario => scenario.expectedHeld === false),
    "Held reference scenario is not permitted"
);

assert.equal(
    totals.MATCH,
    440,
    "Reference comparison incomplete"
);

assert.equal(totals.EXPECTED_HELD, 0);
assert.equal(totals.UNEXPECTED_HELD, 0);
assert.equal(totals.MISMATCH, 0);
assert.equal(totals.ERROR, 0);

console.log("Strict scenario inventory: 55/55 PASS");
console.log("Strict reference agreement: 440/440 PASS");
console.log("RECOVERY REFERENCE REGRESSION: PASS");
