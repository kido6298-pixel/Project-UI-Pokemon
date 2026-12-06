"use strict";

const assert = require("node:assert/strict");
const {Battle, Teams} = require("pokemon-showdown");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

const {
    createWeatherResidualEvent,
    resolveWeatherResidualEvent
} = require("../src/gen4_residual_weather_event");

const {
    createRecoveryResidualEvents,
    resolveRecoveryResidualEvent
} = require("../src/gen4_residual_recovery_event");

const {
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
} = require("../src/gen4_residual_item_event");

const {
    createStatusResidualEvents,
    resolveStatusResidualEvent
} = require("../src/gen4_residual_status_event");

const {
    createBindingResidualEvents,
    resolveBindingResidualEvent
} = require("../src/gen4_residual_binding_event");

const {
    createOrbResidualEvents,
    resolveOrbResidualEvent
} = require("../src/gen4_residual_orb_event");

const id = value =>
    String(value || "").toLowerCase().replace(/[^a-z0-9]/g, "");

const clone = value => JSON.parse(JSON.stringify(value));

const scenarios = [
    {name: "binding_only"},

    {name: "sandstorm", weather: "sandstorm"},
    {name: "hail", weather: "hail"},

    {name: "burn", own: {status: "brn"}},
    {name: "poison", own: {status: "psn"}},
    {name: "toxic", own: {status: "tox", toxicCounter: 2}},

    {name: "leftovers", own: {item: "Leftovers"}},
    {name: "ingrain", ingrain: true},
    {name: "aqua_ring", aquaRing: true},
    {
        name: "multiple_recovery",
        own: {item: "Leftovers"},
        ingrain: true,
        aquaRing: true
    },

    {
        name: "weather_item_burn",
        weather: "sandstorm",
        own: {item: "Leftovers", status: "brn"}
    },
    {
        name: "weather_item_poison",
        weather: "hail",
        own: {item: "Leftovers", status: "psn"}
    },

    {
        name: "magic_guard",
        weather: "sandstorm",
        own: {
            species: "Clefable",
            ability: "Magic Guard",
            status: "brn"
        }
    },

    {
        name: "source_weather_faint_reserve",
        weather: "sandstorm",
        enemy: {hp: 5},
        enemyBench: 1
    },
    {
        name: "source_weather_final_faint",
        weather: "sandstorm",
        enemy: {hp: 5},
        enemyBench: 0
    },
    {
        name: "source_burn_faint_reserve",
        enemy: {hp: 5, status: "brn"},
        enemyBench: 1
    },
    {
        name: "target_status_faint",
        own: {hp: 5, status: "brn"},
        ownBench: 1
    },
    {
        name: "target_binding_final_faint",
        own: {hp: 5},
        ownBench: 0
    },
    {
        name: "weather_double_final_faint",
        weather: "hail",
        own: {hp: 5},
        enemy: {hp: 5},
        ownBench: 0,
        enemyBench: 0
    },

    {name: "flame_orb", own: {item: "Flame Orb"}},
    {name: "toxic_orb", own: {item: "Toxic Orb"}},

    {name: "leech_seed_binding", leechSeed: true},
    {
        name: "leech_seed_leftovers_binding",
        leechSeed: true,
        own: {item: "Leftovers"}
    }
];

assert.equal(scenarios.length, 23);

function setFor(name, options = {}) {
    return {
        name,
        species: options.species || "Blastoise",
        ability: options.ability || "Torrent",
        item: options.item || "",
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

function makeBattle(scenario, trial, index) {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed: [
            1900 + index,
            2900 + trial,
            3900 + index * 16 + trial,
            4900 + trial
        ],
        send() {}
    });

    const ownBench = scenario.ownBench ?? 1;
    const enemyBench = scenario.enemyBench ?? 1;

    const ownTeam = [setFor("own-1", scenario.own)];
    const enemyTeam = [setFor("enemy-1", scenario.enemy)];

    if (ownBench) {
        ownTeam.push(setFor("own-2", {
            species: "Pikachu",
            ability: "Static"
        }));
    }

    if (enemyBench) {
        enemyTeam.push(setFor("enemy-2", {
            species: "Pikachu",
            ability: "Static"
        }));
    }

    battle.setPlayer("p1", {
        name: "Own",
        team: Teams.pack(ownTeam)
    });

    battle.setPlayer("p2", {
        name: "Enemy",
        team: Teams.pack(enemyTeam)
    });

    if (battle.requestState === "teampreview") {
        battle.makeChoices(
            ownBench ? "team 12" : "team 1",
            enemyBench ? "team 12" : "team 1"
        );
    }

    return battle;
}

function snapshot(pokemon, side) {
    const volatiles = {};

    const binding = pokemon.volatiles.partiallytrapped;

    if (binding) {
        volatiles.partiallytrapped = {
            active: true,
            move: id(binding.sourceEffect?.id),
            sourceSide:
                binding.source.side.id === "p1"
                    ? "own"
                    : "enemy",
            sourceMemberId: binding.source.name,
            duration: binding.duration,
            boundDivisor: binding.boundDivisor
        };
    }

    if (pokemon.volatiles.ingrain) {
        volatiles.ingrain = true;
    }

    if (pokemon.volatiles.aquaring) {
        volatiles.aquaring = true;
    }

    if (pokemon.volatiles.leechseed) {
        const effect = pokemon.volatiles.leechseed;

        volatiles.leechseed = {
            active: true,
            sourceSide:
                effect.source.side.id === "p1"
                    ? "own"
                    : "enemy"
        };
    }

    return {
        species: pokemon.species.name,
        memberId: pokemon.name,
        currentHP: pokemon.hp,
        maxHP: pokemon.maxhp,
        baseMaxHP: pokemon.baseMaxhp,
        ability: id(pokemon.ability),
        item: id(pokemon.item),
        types: pokemon.getTypes(),
        status: pokemon.status === "fnt" ? "" : pokemon.status,
        toxicCounter: pokemon.statusState?.stage || 0,
        active: pokemon.isActive,
        activeTurns: pokemon.activeTurns,
        fainted: pokemon.fainted,
        volatiles
    };
}

function buildSchedule(order) {
    const events = [];
    const resolvers = new Map();

    function register(list, resolver) {
        for (const event of list) {
            assert.equal(resolvers.has(event.id), false);
            events.push(event);
            resolvers.set(event.id, resolver);
        }
    }

    register(
        [createWeatherResidualEvent()],
        resolveWeatherResidualEvent
    );

    register(
        createRecoveryResidualEvents(order),
        resolveRecoveryResidualEvent
    );

    register(
        createHeldItemResidualEvents(order),
        resolveHeldItemResidualEvent
    );

    register(
        createStatusResidualEvents(order),
        resolveStatusResidualEvent
    );

    register(
        createBindingResidualEvents(order),
        resolveBindingResidualEvent
    );

    register(
        createOrbResidualEvents(order),
        resolveOrbResidualEvent
    );

    events.sort((a, b) =>
        a.order - b.order ||
        a.subOrder - b.subOrder
    );

    return {events, resolvers};
}

function predict(input, order) {
    const {events, resolvers} = buildSchedule(order);
    const before = clone(input);

    const result = evaluateResidualSchedule(
        {
            ...input,
            schedule: events,
            maxBranches: 4096
        },
        context => {
            const resolver = resolvers.get(context.event.id);
            assert.ok(resolver);
            return resolver(context);
        }
    );

    assert.deepEqual(input, before);

    return result;
}

function normalizeMember(member) {
    return {
        hp: member.currentHP,
        item: id(member.item),
        status: member.currentHP === 0
            ? "fnt"
            : member.status,
        toxicCounter: member.currentHP === 0
            ? 0
            : member.toxicCounter || 0
    };
}

function predictedSnapshot(outcome) {
    return {
        own: normalizeMember(outcome.state.own),
        enemy: normalizeMember(outcome.state.enemy),
        classification: outcome.classification,
        replacement: outcome.replacementRequired
    };
}

function actualSnapshot(battle, own, enemy) {
    let classification = "ongoing";

    if (battle.ended) {
        classification =
            battle.winner === "Own" ? "win" :
            battle.winner === "Enemy" ? "loss" :
            "draw";
    }

    return {
        own: normalizeMember(snapshot(own, "own")),
        enemy: normalizeMember(snapshot(enemy, "enemy")),
        classification,
        replacement: {
            own: !battle.ended && own.hp === 0,
            enemy: !battle.ended && enemy.hp === 0
        }
    };
}

function runScenario(scenario, trial, index) {
    const battle = makeBattle(scenario, trial, index);

    try {
        const own = battle.p1.active[0];
        const enemy = battle.p2.active[0];

        assert.ok(own && enemy);

        // Establish an active turn before applying binding.
        battle.makeChoices("move 1", "move 1");

        assert.equal(battle.ended, false);

        own.hp = scenario.own?.hp ?? 100;
        enemy.hp = scenario.enemy?.hp ?? 100;

        if (scenario.own?.status) {
            assert.ok(own.setStatus(scenario.own.status));
        }

        if (scenario.enemy?.status) {
            assert.ok(enemy.setStatus(scenario.enemy.status));
        }

        if (scenario.own?.status === "tox") {
            own.statusState.stage =
                scenario.own.toxicCounter || 0;
        }

        assert.ok(
            own.addVolatile(
                "partiallytrapped",
                enemy,
                battle.dex.moves.get("wrap")
            )
        );

        own.volatiles.partiallytrapped.duration = 4;

        if (scenario.ingrain) {
            assert.ok(own.addVolatile(
                "ingrain",
                own,
                battle.dex.moves.get("ingrain")
            ));
        }

        if (scenario.aquaRing) {
            assert.ok(own.addVolatile(
                "aquaring",
                own,
                battle.dex.moves.get("aquaring")
            ));
        }

        if (scenario.leechSeed) {
            assert.ok(own.addVolatile(
                "leechseed",
                enemy,
                battle.dex.moves.get("leechseed")
            ));
        }

        if (scenario.weather) {
            assert.ok(battle.field.setWeather(
                scenario.weather,
                enemy,
                battle.dex.moves.get(scenario.weather)
            ));
        }

        const input = {
            own: snapshot(own, "own"),
            enemy: snapshot(enemy, "enemy"),
            field: {
                weather: battle.field.weather || "none",
                weatherSuppressed: false
            },
            ownBench: scenario.ownBench ?? 1,
            enemyBench: scenario.enemyBench ?? 1
        };

        // Compare both possible same-priority orders.
        // This is outcome support, not order probability validation.
        const predictions = [
            predict(input, ["own", "enemy"]),
            predict(input, ["enemy", "own"])
        ];

        const evaluated = predictions.filter(
            result => result.status === "evaluated"
        );

        if (evaluated.length !== predictions.length) {
            return {
                status: "held",
                reasons: predictions.map(r => ({
                    status: r.status,
                    reason: r.reason
                }))
            };
        }

        const start = battle.log.length;

        battle.makeChoices("move 1", "move 1");

        const actual = actualSnapshot(battle, own, enemy);

        const possible = evaluated.flatMap(
            result => result.outcomes.map(predictedSnapshot)
        );

        const matched = possible.some(candidate =>
            JSON.stringify(candidate) === JSON.stringify(actual)
        );

        return {
            status: matched ? "matched" : "mismatched",
            actual,
            possible,
            log: matched ? [] : battle.log.slice(start)
        };
    } finally {
        battle.destroy();
    }
}

const totals = {
    battles: 0,
    matched: 0,
    mismatched: 0,
    held: 0,
    errors: 0
};

const failures = [];
const groups = [];

for (let index = 0; index < scenarios.length; index++) {
    const scenario = scenarios[index];

    const group = {
        name: scenario.name,
        battles: 0,
        matched: 0,
        mismatched: 0,
        held: 0,
        errors: 0
    };

    for (let trial = 0; trial < 16; trial++) {
        group.battles++;
        totals.battles++;

        try {
            const result = runScenario(scenario, trial, index);

            group[result.status]++;
            totals[result.status]++;

            if (result.status !== "matched") {
                failures.push({
                    scenario: scenario.name,
                    trial,
                    ...result
                });
            }
        } catch (error) {
            group.errors++;
            totals.errors++;

            failures.push({
                scenario: scenario.name,
                trial,
                status: "error",
                message: error.message,
                stack: error.stack
            });
        }
    }

    groups.push(group);
}

console.log("=== GROUP RESULTS ===");

for (const group of groups) {
    console.log("GROUP_RESULT " + JSON.stringify(group));
}

console.log("=== FAILURE DETAILS ===");

for (const group of groups) {
    const failure = failures.find(
        entry => entry.scenario === group.name
    );

    if (failure) {
        console.log(
            "FAILURE_DETAIL " + JSON.stringify(failure)
        );
    }
}

assert.equal(totals.battles, 368);

assert.equal(
    totals.matched +
    totals.mismatched +
    totals.held +
    totals.errors,
    totals.battles
);

console.log("=== COMPARISON SUMMARY ===");
console.log("Scenarios: " + scenarios.length);
console.log("Total battles: " + totals.battles);
console.log("Matched battles: " + totals.matched);
console.log("Mismatched battles: " + totals.mismatched);
console.log("Held battles: " + totals.held);
console.log("Runtime errors: " + totals.errors);

const accepted =
    totals.matched === 368 &&
    totals.mismatched === 0 &&
    totals.held === 0 &&
    totals.errors === 0;

console.log(
    "COMPLEX_REFERENCE_ACCEPTANCE: " +
    (accepted ? "PASS" : "HELD")
);

assert.equal(scenarios.length, 23);
assert.equal(groups.length, 23);
assert.equal(totals.battles, 368);
assert.equal(totals.matched, 368);
assert.equal(totals.mismatched, 0);
assert.equal(totals.held, 0);
assert.equal(totals.errors, 0);
assert.equal(failures.length, 0);

assert.equal(
    new Set(groups.map(group => group.name)).size,
    23
);

for (const group of groups) {
    assert.equal(group.battles, 16, group.name);
    assert.equal(group.matched, 16, group.name);
    assert.equal(group.mismatched, 0, group.name);
    assert.equal(group.held, 0, group.name);
    assert.equal(group.errors, 0, group.name);
}

assert.equal(accepted, true);
