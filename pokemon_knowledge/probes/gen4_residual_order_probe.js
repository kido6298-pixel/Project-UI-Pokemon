const { Battle } = require("pokemon-showdown");

function pokemon(species, ability, item = "") {
    return {
        name: species,
        species,
        ability,
        item,
        moves: ["Splash"],
        level: 50,
        nature: "Hardy",
        evs: {hp:0, atk:0, def:0, spa:0, spd:0, spe:0},
        ivs: {hp:31, atk:31, def:31, spa:31, spd:31, spe:31}
    };
}

function createBattle(item = "Leftovers") {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed: [1,2,3,4]
    });

    battle.setPlayer("p1", {
        name: "Test1",
        team: [pokemon("Blastoise", "Torrent", item)]
    });

    battle.setPlayer("p2", {
        name: "Test2",
        team: [pokemon("Bulbasaur", "Overgrow")]
    });

    if (battle.requestState === "teampreview") {
        battle.makeChoices("team 1", "team 1");
    }

    return battle;
}

const results = [];

function probe(name, config) {
    try {
        const battle = createBattle(
            config.item === undefined
                ? "Leftovers"
                : config.item
        );

        const own = battle.p1.active[0];
        const enemy = battle.p2.active[0];

        own.hp = config.hp;
        enemy.hp = 30;

        if (config.weather) {
            battle.field.setWeather("sandstorm", own);
        }

        if (config.status) {
            own.setStatus(config.status);
        }

        for (const id of config.volatiles || []) {
            const source = [
                "leechseed",
                "partiallytrapped"
            ].includes(id) ? enemy : own;

            const move = id === "partiallytrapped"
                ? "whirlpool"
                : id;

            const applied = own.addVolatile(
                id,
                source,
                battle.dex.moves.get(move)
            );

            if (!applied) {
                throw new Error(
                    "Volatile application failed: " + id
                );
            }
        }

        const start = battle.log.length;
        const ownBefore = own.hp;
        const enemyBefore = enemy.hp;

        battle.makeChoices("move 1", "move 1");

        const log = battle.log.slice(start);

        const events = log.filter(line =>
            /^\|(-damage|-heal|-weather|-status|-end|-start|faint|win|tie)\|/.test(line)
        );

        results.push({
            name,
            status: "OBSERVED",
            config,
            maxHP: own.maxhp,
            ownBefore,
            ownAfter: own.hp,
            enemyBefore,
            enemyAfter: enemy.hp,
            ownFainted: own.fainted,
            battleEnded: battle.ended,
            events
        });

    } catch (error) {
        results.push({
            name,
            status: "PROBE_ERROR",
            error: String(error)
        });
    }
}

probe("combined_residuals", {
    hp: 100,
    weather: true,
    status: "brn",
    volatiles: [
        "aquaring",
        "leechseed",
        "partiallytrapped"
    ]
});

probe("combined_residuals_toxic", {
    hp: 100,
    weather: true,
    status: "tox",
    volatiles: [
        "aquaring",
        "leechseed",
        "partiallytrapped"
    ]
});

probe("ingrain_and_aquaring", {
    hp: 50,
    volatiles: [
        "ingrain",
        "aquaring",
        "leechseed"
    ]
});

probe("weather_before_recovery", {
    hp: 9,
    weather: true
});

probe("leftovers_before_leechseed", {
    hp: 11,
    volatiles: ["leechseed"]
});

probe("leechseed_before_burn", {
    hp: 15,
    status: "brn",
    volatiles: ["leechseed"]
});

probe("burn_before_binding", {
    hp: 10,
    item: "",
    status: "brn",
    volatiles: ["partiallytrapped"]
});

probe("toxic_orb_activation", {
    hp: 100,
    item: "Toxic Orb"
});

probe("flame_orb_activation", {
    hp: 100,
    item: "Flame Orb"
});

console.log("\n=== RESIDUAL ORDER OBSERVATIONS ===");

for (const result of results) {
    console.log(JSON.stringify(result));
}

console.log("\n=== PROBE SUMMARY ===");

const errors = results.filter(
    x => x.status === "PROBE_ERROR"
).length;

console.log({
    total: results.length,
    observed: results.length - errors,
    errors
});

if (errors) {
    process.exitCode = 1;
}
module.exports = results;
