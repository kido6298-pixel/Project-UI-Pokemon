"use strict";

const assert = require("node:assert/strict");

const {
    Battle,
    Teams
} = require("pokemon-showdown");

const {
    createAbilityResidualEvents,
    resolveAbilityResidualEvent
} = require("../src/gen4_residual_ability_event");

const events = createAbilityResidualEvents();

let comparisons = 0;
let passed = 0;
let failed = 0;
let battles = 0;
let controlledRandomCalls = 0;

const groups = {
    shed_skin: {passed:0, failed:0},
    speed_boost: {passed:0, failed:0},
    bad_dreams: {passed:0, failed:0}
};

function test(group, name, fn) {
    comparisons++;

    try {
        fn();
        passed++;
        groups[group].passed++;
    }
    catch (error) {
        failed++;
        groups[group].failed++;

        console.log("FAIL:", group, name);
        console.log(error.stack);
    }
}

function setFor(ability, hpIV = 31) {
    return {
        species:"Blastoise",
        name:"Blastoise",
        ability,
        item:"",
        moves:["Splash"],
        nature:"Hardy",
        level:50,
        evs:{
            hp:0, atk:0, def:0,
            spa:0, spd:0, spe:0
        },
        ivs:{
            hp:hpIV, atk:31, def:31,
            spa:31, spd:31, spe:31
        }
    };
}

function reserve() {
    return {
        species:"Pikachu",
        ability:"Static",
        moves:["Splash"],
        level:50
    };
}

function withBattle(options, fn) {
    const battle = new Battle({
        formatid:"gen4customgame",
        seed:[options.seed + 1,2,3,4],
        send(){}
    });

    battles++;

    try {
        battle.setPlayer("p1",{
            name:"Own",
            team:Teams.pack([
                setFor(
                    options.ownAbility,
                    options.ownIV ?? 31
                ),
                reserve()
            ])
        });

        battle.setPlayer("p2",{
            name:"Enemy",
            team:Teams.pack([
                setFor(
                    options.enemyAbility,
                    options.enemyIV ?? 31
                ),
                reserve()
            ])
        });

        if (battle.requestState === "teampreview") {
            battle.makeChoices("team 12","team 12");
        }

        const own = battle.p1.active[0];
        const enemy = battle.p2.active[0];

        assert.ok(own);
        assert.ok(enemy);

        fn(battle,own,enemy);
    }
    finally {
        battle.destroy();
    }
}

function assignStatus(pokemon,status) {
    pokemon.status = status;

    pokemon.statusState = {
        id:status,
        target:pokemon
    };

    if (status === "slp") {
        pokemon.statusState.time = 4;
        pokemon.statusState.startTime = 4;
    }

    if (status === "tox") {
        pokemon.statusState.stage = 3;
    }
}

function suppress(pokemon) {
    pokemon.volatiles.gastroacid = {
        id:"gastroacid",
        target:pokemon
    };
}

function snapshot(pokemon) {
    return {
        species:pokemon.species.name,
        ability:pokemon.ability,
        abilitySuppressed:pokemon.ignoringAbility(),
        currentHP:pokemon.hp,
        maxHP:pokemon.maxhp,
        baseMaxHP:pokemon.baseMaxhp,
        status:pokemon.status,
        active:pokemon.isActive,
        activeTurns:pokemon.activeTurns,
        fainted:pokemon.hp === 0,
        boosts:{...pokemon.boosts},
        toxicCounter:
            pokemon.status === "tox"
                ? pokemon.statusState.stage ?? 0
                : 0,
        sleepState:
            pokemon.status === "slp"
                ? {
                    remaining:
                        pokemon.statusState.time
                }
                : null
    };
}

function snapshotState(own,enemy) {
    return {
        own:snapshot(own),
        enemy:snapshot(enemy),
        field:{}
    };
}

function calculate(prefix,side,state) {
    const event = events.find(
        value =>
            value.id === prefix + "_residual_" + side
    );

    assert.ok(event);

    const original = JSON.stringify(state);

    const result = resolveAbilityResidualEvent({
        event,
        state
    });

    assert.equal(JSON.stringify(state),original);
    assert.equal(result.status,"evaluated",result.reason);

    const sum = result.outcomes.reduce(
        (total,branch) =>
            total + branch.probability,
        0
    );

    assert.ok(Math.abs(sum - 1) < 1e-12);

    return result.outcomes;
}

function invoke(battle,pokemon,ability) {
    const effect = battle.dex.abilities.get(ability);

    battle.singleEvent(
        "Residual",
        effect,
        pokemon.abilityState,
        pokemon
    );
}

function invokeControlledShedSkin(
    battle,pokemon,success
) {
    const original = battle.randomChance;
    let calls = 0;

    battle.randomChance = function(numerator,denominator) {
        if (
            numerator === 33 &&
            denominator === 100
        ) {
            calls++;
            controlledRandomCalls++;
            return success;
        }

        return original.call(
            this,numerator,denominator
        );
    };

    try {
        invoke(battle,pokemon,"shedskin");
    }
    finally {
        battle.randomChance = original;
    }

    return calls;
}

function normalized(pokemon) {
    return {
        hp:pokemon.currentHP,
        status:
            pokemon.currentHP === 0
                ? "fnt"
                : pokemon.status ?? "",
        speedStage:pokemon.boosts.spe,
        fainted:pokemon.currentHP === 0
    };
}

function compareState(expected,own,enemy) {
    const actual = snapshotState(own,enemy);

    assert.deepEqual(
        normalized(expected.own),
        normalized(actual.own),
        "Own state mismatch"
    );

    assert.deepEqual(
        normalized(expected.enemy),
        normalized(actual.enemy),
        "Enemy state mismatch"
    );
}

function sourceOptions(side,ability,seed,other="Torrent") {
    return {
        seed,
        ownAbility:
            side === "own" ? ability : other,
        enemyAbility:
            side === "enemy" ? ability : other
    };
}

console.log("=== SHED SKIN REFERENCE ===");

for (const side of ["own","enemy"]) {
    for (const status of [
        "","brn","psn","tox","par","slp","frz"
    ]) {
        for (const suppressed of [false,true]) {
            for (const success of [false,true]) {
                for (let seed = 0; seed < 4; seed++) {
                    const name = JSON.stringify({
                        side,status,suppressed,
                        success,seed
                    });

                    test("shed_skin",name,() => {
                        withBattle(
                            sourceOptions(
                                side,"Shed Skin",seed
                            ),
                            (battle,own,enemy) => {
                                const actor =
                                    side === "own"
                                        ? own : enemy;

                                assignStatus(actor,status);

                                if (suppressed) {
                                    suppress(actor);
                                }

                                const state =
                                    snapshotState(own,enemy);

                                const branches = calculate(
                                    "shed_skin",side,state
                                );

                                const eligible =
                                    status !== "" &&
                                    !suppressed;

                                let expected;

                                if (eligible) {
                                    assert.equal(
                                        branches.length,2
                                    );

                                    expected = branches.find(
                                        branch =>
                                            success
                                                ? branch.state[side].status === ""
                                                : branch.state[side].status === status
                                    );

                                    assert.ok(expected);

                                    assert.equal(
                                        expected.probability,
                                        success ? 0.33 : 0.67
                                    );

                                    if (success) {
                                        assert.equal(
                                            expected.state[side].toxicCounter,
                                            0
                                        );

                                        assert.equal(
                                            expected.state[side].sleepState,
                                            null
                                        );
                                    }
                                }
                                else {
                                    assert.equal(
                                        branches.length,1
                                    );

                                    expected = branches[0];

                                    assert.equal(
                                        expected.probability,1
                                    );
                                }

                                const calls =
                                    invokeControlledShedSkin(
                                        battle,actor,success
                                    );

                                assert.equal(
                                    calls,eligible ? 1 : 0
                                );

                                compareState(
                                    expected.state,own,enemy
                                );
                            }
                        );
                    });
                }
            }
        }
    }
}

console.log("=== SPEED BOOST REFERENCE ===");

for (const side of ["own","enemy"]) {
    for (let stage = -6; stage <= 6; stage++) {
        for (const activeTurns of [0,1,2]) {
            for (const suppressed of [false,true]) {
                for (let seed = 0; seed < 4; seed++) {
                    const name = JSON.stringify({
                        side,stage,activeTurns,
                        suppressed,seed
                    });

                    test("speed_boost",name,() => {
                        withBattle(
                            sourceOptions(
                                side,"Speed Boost",seed
                            ),
                            (battle,own,enemy) => {
                                const actor =
                                    side === "own"
                                        ? own : enemy;

                                actor.activeTurns =
                                    activeTurns;

                                actor.boosts.spe = stage;
                                actor.boosts.atk = 2;

                                if (suppressed) {
                                    suppress(actor);
                                }

                                const branches = calculate(
                                    "speed_boost",
                                    side,
                                    snapshotState(own,enemy)
                                );

                                assert.equal(
                                    branches.length,1
                                );

                                invoke(
                                    battle,actor,"speedboost"
                                );

                                compareState(
                                    branches[0].state,
                                    own,enemy
                                );

                                assert.equal(
                                    actor.boosts.atk,2
                                );
                            }
                        );
                    });
                }
            }
        }
    }
}

console.log("=== BAD DREAMS REFERENCE ===");

const dreamCases = [
    {name:"sleep",status:"slp"},
    {name:"healthy",status:""},
    {name:"burn",status:"brn"},
    {name:"poison",status:"psn"},
    {name:"toxic",status:"tox"},
    {name:"paralysis",status:"par"},
    {name:"freeze",status:"frz"},
    {
        name:"magic_guard",
        status:"slp",
        targetAbility:"Magic Guard"
    },
    {
        name:"suppressed_magic_guard",
        status:"slp",
        targetAbility:"Magic Guard",
        targetSuppressed:true
    },
    {
        name:"suppressed_source",
        status:"slp",
        sourceSuppressed:true
    },
    {
        name:"lethal_1",
        status:"slp",
        hp:1
    },
    {
        name:"lethal_19",
        status:"slp",
        hp:19
    },
    {
        name:"survive_20",
        status:"slp",
        hp:20
    },
    {
        name:"odd_max_hp",
        status:"slp",
        hpIV:29
    }
];

for (const side of ["own","enemy"]) {
    for (const scenario of dreamCases) {
        for (let seed = 0; seed < 8; seed++) {
            test(
                "bad_dreams",
                JSON.stringify({
                    side,
                    scenario:scenario.name,
                    seed
                }),
                () => {
                    const options = sourceOptions(
                        side,
                        "Bad Dreams",
                        seed,
                        scenario.targetAbility ?? "Torrent"
                    );

                    if (side === "own") {
                        options.enemyIV =
                            scenario.hpIV ?? 31;
                    }
                    else {
                        options.ownIV =
                            scenario.hpIV ?? 31;
                    }

                    withBattle(
                        options,
                        (battle,own,enemy) => {
                            const actor =
                                side === "own"
                                    ? own : enemy;

                            const target =
                                side === "own"
                                    ? enemy : own;

                            assignStatus(
                                target,scenario.status
                            );

                            if (scenario.hp !== undefined) {
                                target.hp = scenario.hp;
                            }

                            if (scenario.sourceSuppressed) {
                                suppress(actor);
                            }

                            if (scenario.targetSuppressed) {
                                suppress(target);
                            }

                            const branches = calculate(
                                "bad_dreams",
                                side,
                                snapshotState(own,enemy)
                            );

                            assert.equal(
                                branches.length,1
                            );

                            invoke(
                                battle,actor,"baddreams"
                            );

                            compareState(
                                branches[0].state,
                                own,enemy
                            );
                        }
                    );
                }
            );
        }
    }
}

console.log("\n=== ABILITY REFERENCE SUMMARY ===");

for (const [group,result] of Object.entries(groups)) {
    console.log(
        group + ":",
        result.passed + "/" +
        (result.passed + result.failed)
    );
}

console.log("Comparisons:",comparisons);
console.log("Battles:",battles);
console.log("Passed:",passed);
console.log("Failed:",failed);
console.log("Controlled random calls:",controlledRandomCalls);
console.log("Expected comparisons: 1072");
console.log("Expected controlled random calls: 96");
console.log("Reference boundary: isolated residual callback");
console.log("Natural turn integration: NOT TESTED HERE");
console.log("Independent cartridge validation: NOT COMPLETED");

if (
    failed ||
    comparisons !== 1072 ||
    controlledRandomCalls !== 96
) {
    console.log("ABILITY_REFERENCE: HELD");
    process.exitCode = 1;
}
else {
    console.log("ABILITY_REFERENCE: PASS");
}
