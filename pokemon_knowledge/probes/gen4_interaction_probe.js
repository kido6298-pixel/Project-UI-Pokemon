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
        evs: {hp:0, atk:0, def:0, spa:0, spd:0, spe:0},
        ivs: {hp:31, atk:31, def:31, spa:31, spd:31, spe:31}
    };
}

function createBattle(own, enemy, seed = [1,2,3,4]) {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed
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
        results.push({
            name,
            status: "OBSERVED",
            ...fn()
        });
    } catch (error) {
        results.push({
            name,
            status: "PROBE_ERROR",
            error: String(error)
        });
    }
}

// Sandstorm interactions
for (const [species, ability, enemyAbility] of [
    ["Metagross", "Clear Body", "Swift Swim"],
    ["Golem", "Rock Head", "Cloud Nine"],
    ["Blastoise", "Torrent", "Cloud Nine"],
    ["Cacturne", "Sand Veil", "Swift Swim"]
]) {
    probe("sandstorm:" + species + ":" + enemyAbility, () => {
        const battle = createBattle(
            pokemon(species, ability),
            pokemon("Golduck", enemyAbility)
        );

        const p = battle.p1.active[0];
        const hp = p.hp;
        const spd = p.getStat("spd");

        battle.field.setWeather("sandstorm", p);

        const modifiedSpD = p.getStat("spd");
        const effectiveWeather = p.effectiveWeather();

        battle.makeChoices("move 1", "move 1");

        return {
            maxHP: p.maxhp,
            hpLoss: hp - p.hp,
            spdBefore: spd,
            spdAfter: modifiedSpD,
            effectiveWeather
        };
    });
}

// Paralysis rounding boundaries
probe("paralysis:rounding", () => {
    const battle = createBattle(
        pokemon("Ursaring", "Guts"),
        pokemon("Magikarp", "Swift Swim")
    );

    const p = battle.p1.active[0];
    const values = [];

    p.setStatus("par");

    for (let speed = 70; speed <= 85; speed++) {
        p.storedStats.spe = speed;

        values.push({
            base: speed,
            modified: p.getStat("spe"),
            exact: speed / 4
        });
    }

    return {values};
});

// Leech Seed interactions
for (const test of [
    {name:"normal", ability:"Torrent", item:"", hp:154},
    {name:"low_hp", ability:"Torrent", item:"", hp:3},
    {name:"bigroot_low_hp", ability:"Torrent", item:"Big Root", hp:3},
    {name:"liquidooze", ability:"Liquid Ooze", item:"", hp:154},
    {name:"liquidooze_bigroot", ability:"Liquid Ooze", item:"Big Root", hp:154},
    {name:"magicguard", ability:"Magic Guard", item:"", hp:154},
    {name:"rounding", ability:"Torrent", item:"Big Root", hp:16}
]) {
    probe("leechseed:" + test.name, () => {
        const battle = createBattle(
            pokemon("Bulbasaur", "Overgrow", test.item),
            pokemon("Blastoise", test.ability)
        );

        const own = battle.p1.active[0];
        const enemy = battle.p2.active[0];

        own.hp = 40;
        enemy.hp = Math.min(test.hp, enemy.maxhp);

        const ownBefore = own.hp;
        const enemyBefore = enemy.hp;

        const applied = enemy.addVolatile(
            "leechseed",
            own,
            battle.dex.moves.get("leechseed")
        );

        battle.makeChoices("move 1", "move 1");

        return {
            applied,
            ability: enemy.ability,
            item: own.item,
            enemyMaxHP: enemy.maxhp,
            enemyBefore,
            enemyAfter: enemy.hp,
            enemyDamage: enemyBefore - enemy.hp,
            ownBefore,
            ownAfter: own.hp,
            ownHPChange: own.hp - ownBefore,
            enemyFainted: enemy.fainted
        };
    });
}

// Binding duration and residual damage
for (const item of ["", "Grip Claw"]) {
    for (let index = 1; index <= 12; index++) {
        probe(
            "whirlpool:" + (item || "noitem") + ":" + index,
            () => {
                const battle = createBattle(
                    pokemon("Blastoise", "Torrent", item),
                    pokemon("Snorlax", "Thick Fat"),
                    [index, 2, 3, 4]
                );

                const own = battle.p1.active[0];
                const enemy = battle.p2.active[0];

                const applied = enemy.addVolatile(
                    "partiallytrapped",
                    own,
                    battle.dex.moves.get("whirlpool")
                );

                if (!applied) {
                    throw new Error("Binding state not applied");
                }

                const initialDuration =
                    enemy.volatiles.partiallytrapped.duration;

                const turns = [];

                for (let turn = 1; turn <= 10; turn++) {
                    const hpBefore = enemy.hp;

                    battle.makeChoices("move 1", "move 1");

                    const state =
                        enemy.volatiles.partiallytrapped;

                    turns.push({
                        turn,
                        damage: hpBefore - enemy.hp,
                        active: Boolean(state),
                        remainingDuration:
                            state ? state.duration : null
                    });

                    if (!state || battle.ended) break;
                }

                return {
                    item: own.item,
                    maxHP: enemy.maxhp,
                    initialDuration,
                    damageTicks: turns.filter(
                        x => x.damage > 0
                    ).length,
                    turns
                };
            }
        );
    }
}

console.log("\n=== INTERACTION OBSERVATIONS ===");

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

console.log("=== INTERACTION PROBE FINISHED ===");
module.exports = results;
