const { Battle } = require("pokemon-showdown");

function pokemon(species, ability, item = "", moves = ["Splash"]) {
    return {
        name: species,
        species,
        ability,
        item,
        moves,
        level: 50,
        nature: "Hardy",
        evs: {hp: 0, atk: 0, def: 0, spa: 0, spd: 0, spe: 0},
        ivs: {hp: 31, atk: 31, def: 31, spa: 31, spd: 31, spe: 31}
    };
}

function createBattle(own, enemy) {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed: [1, 2, 3, 4]
    });

    battle.setPlayer("p1", {
        name: "Test1",
        team: [own]
    });

    battle.setPlayer("p2", {
        name: "Test2",
        team: [enemy]
    });

    if (battle.requestState === "teampreview") {
        battle.makeChoices("team 1", "team 1");
    }

    if (!battle.p1.active[0] || !battle.p2.active[0]) {
        throw new Error("Active Pokemon unavailable");
    }

    return battle;
}

const results = [];

function probe(name, fn) {
    try {
        const result = fn();

        results.push({
            name,
            status: "OBSERVED",
            ...result
        });
    } catch (error) {
        results.push({
            name,
            status: "PROBE_ERROR",
            error: String(error)
        });
    }
}

for (const [species, ability] of [
    ["Tyranitar", "Unnerve"],
    ["Golem", "Rock Head"],
    ["Aerodactyl", "Pressure"],
    ["Garchomp", "Sand Veil"],
    ["Blastoise", "Torrent"],
    ["Clefable", "Magic Guard"]
]) {
    probe("sandstorm:" + species, () => {
        const battle = createBattle(
            pokemon(species, ability),
            pokemon("Magikarp", "Swift Swim")
        );

        const p = battle.p1.active[0];

        const spdBefore = p.getStat("spd");
        const hpBefore = p.hp;

        battle.field.setWeather("sandstorm", p);

        const spdAfter = p.getStat("spd");

        battle.makeChoices("move 1", "move 1");

        return {
            species,
            actualAbility: p.ability,
            types: p.getTypes(),
            maxHP: p.maxhp,
            spdBefore,
            spdAfter,
            spdRatio: spdAfter / spdBefore,
            hpBefore,
            hpAfter: p.hp,
            hpLoss: hpBefore - p.hp,
            weather: battle.field.weather
        };
    });
}

for (const [species, ability] of [
    ["Ursaring", "Guts"],
    ["Ursaring", "Quick Feet"],
    ["Clefable", "Magic Guard"]
]) {
    probe("paralysis:" + ability, () => {
        const battle = createBattle(
            pokemon(species, ability),
            pokemon("Magikarp", "Swift Swim")
        );

        const p = battle.p1.active[0];

        const speedBefore = p.getStat("spe");

        p.setStatus("par");

        const speedAfter = p.getStat("spe");

        return {
            species,
            actualAbility: p.ability,
            statusCondition: p.status,
            speedBefore,
            speedAfter,
            speedRatio: speedAfter / speedBefore
        };
    });
}

for (const item of ["", "Big Root"]) {
    probe("leechseed:" + (item || "noitem"), () => {
        const battle = createBattle(
            pokemon("Bulbasaur", "Overgrow", item,
                ["Leech Seed", "Splash"]),
            pokemon("Blastoise", "Torrent")
        );

        const own = battle.p1.active[0];
        const enemy = battle.p2.active[0];

        own.hp = 1;

        const ownBefore = own.hp;
        const enemyBefore = enemy.hp;

        enemy.addVolatile(
            "leechseed",
            own,
            battle.dex.moves.get("leechseed")
        );

        battle.makeChoices("move 2", "move 1");

        return {
            item: own.item,
            enemyMaxHP: enemy.maxhp,
            ownBefore,
            ownAfter: own.hp,
            enemyBefore,
            enemyAfter: enemy.hp,
            damage: enemyBefore - enemy.hp,
            recovered: own.hp - ownBefore,
            leechSeedActive: Boolean(enemy.volatiles.leechseed)
        };
    });
}

console.log("\n=== RUNTIME OBSERVATIONS ===");

for (const result of results) {
    console.log(JSON.stringify(result));
}

console.log("\n=== PROBE SUMMARY ===");
console.log({
    total: results.length,
    observed: results.filter(
        x => x.status === "OBSERVED"
    ).length,
    errors: results.filter(
        x => x.status === "PROBE_ERROR"
    ).length
});

console.log("=== RUNTIME PROBE FINISHED ===");
module.exports = results;
