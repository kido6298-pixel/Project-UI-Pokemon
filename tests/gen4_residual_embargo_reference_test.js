"use strict";

const assert = require("node:assert/strict");
const {Battle,Dex} = require("pokemon-showdown");

const {
    createEmbargoResidualEvents,
    resolveEmbargoResidualEvent
} = require("../src/gen4_residual_embargo_event");

const {
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
} = require("../src/gen4_residual_item_event");

const {
    createOrbResidualEvents,
    resolveOrbResidualEvent
} = require("../src/gen4_residual_orb_event");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

const dex = Dex.mod("gen4");
const order = ["own","enemy"];

const embargoEvents =
    createEmbargoResidualEvents(order);

const itemEvents =
    createHeldItemResidualEvents(order);

const orbEvents =
    createOrbResidualEvents(order);

const schedule = [
    ...itemEvents,
    ...embargoEvents,
    ...orbEvents
];

const stats = {
    battles:0,
    comparisons:0,
    matched:0,
    mismatched:0,
    errors:0,
    durationChecks:0,
    expirationChecks:0,
    remainingChecks:0,
    itemOrderChecks:0,
    orbOrderChecks:0,
    berryUpdateChecks:0,
    klutzChecks:0,
    suppressedKlutzChecks:0,
    immutabilityChecks:0
};

const failures = [];
const categories = {};

function team() {
    return [{
        name:"Blastoise",
        species:"Blastoise",
        ability:"Torrent",
        item:"",
        nature:"Hardy",
        moves:["splash"],
        level:50,
        evs:{
            hp:0,atk:0,def:0,
            spa:0,spd:0,spe:0
        },
        ivs:{
            hp:31,atk:31,def:31,
            spa:31,spd:31,spe:31
        }
    }];
}

function createBattle(seed) {
    const battle = new Battle({
        formatid:"gen4customgame",
        seed:[seed,seed+1,seed+2,seed+3]
    });

    battle.setPlayer("p1",{
        name:"Own",
        team:team()
    });

    battle.setPlayer("p2",{
        name:"Enemy",
        team:team()
    });

    if (battle.requestState === "teampreview") {
        battle.makeChoices("team 1","team 1");
    }

    battle.makeChoices("move 1","move 1");

    return battle;
}

function snapshot(pokemon,side) {
    const embargo = pokemon.volatiles.embargo;

    const volatiles = {};

    if (embargo) {
        volatiles.embargo = {
            active:true,
            duration:embargo.duration
        };
    }

    return {
        species:pokemon.species.name,
        memberId:side+"-1",
        currentHP:pokemon.hp,
        maxHP:pokemon.maxhp,
        baseMaxHP:pokemon.baseMaxhp,
        types:pokemon.getTypes(),
        item:pokemon.item,
        ability:pokemon.ability,
        nature:"Hardy",
        abilitySuppressed:
            Boolean(pokemon.volatiles.gastroacid),
        itemSuppressed:false,
        embargo:Boolean(embargo),
        gluttonyActive:false,
        status:pokemon.status || "",
        toxicCounter:
            pokemon.statusState?.stage || 0,
        sleepState:null,
        confused:false,
        confusionState:null,
        boosts:{...pokemon.boosts},
        focusEnergy:false,
        active:true,
        activeTurns:pokemon.activeTurns,
        fainted:pokemon.fainted,
        volatiles
    };
}

function comparable(pokemon) {
    return {
        hp:pokemon.currentHP,
        item:pokemon.item,
        status:pokemon.status,
        embargo:pokemon.embargo,
        duration:
            pokemon.volatiles?.embargo?.duration
                ?? null
    };
}

function predict(state) {
    const original = structuredClone(state);

    const result = evaluateResidualSchedule({
        ...state,
        ownBench:0,
        enemyBench:0,
        schedule,
        maxBranches:4096
    },({event,state}) => {
        if (
            event.id.startsWith(
                "held_item_residual_"
            )
        ) {
            return resolveHeldItemResidualEvent({
                event,state
            });
        }

        if (
            event.id.startsWith(
                "embargo_residual_"
            )
        ) {
            return resolveEmbargoResidualEvent({
                event,state
            });
        }

        if (
            event.id.startsWith(
                "orb_residual_"
            )
        ) {
            return resolveOrbResidualEvent({
                event,state
            });
        }

        throw new Error("Unknown event");
    });

    assert.deepEqual(state,original);

    stats.immutabilityChecks++;

    assert.equal(
        result.status,
        "evaluated",
        JSON.stringify(result)
    );

    assert.equal(result.outcomes.length,1);
    assert.equal(result.probabilitySum,1);

    return result.outcomes[0].state;
}

const scenarios = [];

for (const duration of [1,2,3,4,5]) {
    for (const side of order) {
        scenarios.push({
            category:"duration",
            duration,
            side,
            item:"",
            hp:100,
            ability:"torrent"
        });
    }
}

for (const item of [
    "leftovers",
    "blacksludge",
    "flameorb",
    "toxicorb",
    "sitrusberry",
    "oranberry"
]) {
    for (const duration of [1,2,5]) {
        for (const mode of [
            "normal",
            "klutz",
            "suppressed_klutz"
        ]) {
            scenarios.push({
                category:
                    item.endsWith("berry")
                        ? "berry_update"
                        : item.endsWith("orb")
                            ? "orb_order"
                            : "held_item_order",
                side:"own",
                duration,
                item,
                hp:60,
                ability:
                    mode === "normal"
                        ? "torrent"
                        : "klutz",
                suppressAbility:
                    mode === "suppressed_klutz"
            });
        }
    }
}

function recordCategory(category,passed) {
    categories[category] ??= {
        comparisons:0,
        passed:0,
        failed:0
    };

    categories[category].comparisons++;

    if (passed) {
        categories[category].passed++;
    } else {
        categories[category].failed++;
    }
}

for (const scenario of scenarios) {
    for (let seed=1;seed<=8;seed++) {
        let battle;

        try {
            battle = createBattle(seed);
            stats.battles++;

            const own = battle.p1.active[0];
            const enemy = battle.p2.active[0];

            const target =
                scenario.side === "own"
                    ? own
                    : enemy;

            const opponent =
                target === own ? enemy : own;

            target.hp = scenario.hp;

            if (scenario.ability === "klutz") {
                target.setAbility("klutz");
            }

            if (scenario.suppressAbility) {
                target.addVolatile(
                    "gastroacid",
                    opponent,
                    dex.moves.get("gastroacid")
                );

                assert.ok(
                    target.volatiles.gastroacid
                );
            }

            const applied = target.addVolatile(
                "embargo",
                opponent,
                dex.moves.get("embargo")
            );

            assert.ok(applied);
            assert.ok(target.volatiles.embargo);

            assert.equal(
                target.volatiles.embargo.duration,
                5
            );

            target.volatiles.embargo.duration =
                scenario.duration;

            target.item = scenario.item;

            target.itemState = {
                id:scenario.item,
                target
            };

            const initial = {
                own:snapshot(own,"own"),
                enemy:snapshot(enemy,"enemy"),
                field:{
                    weather:"none",
                    weatherSuppressed:false
                }
            };

            const predicted = predict(initial);

            const expectedState = {
                own:comparable(predicted.own),
                enemy:comparable(predicted.enemy)
            };

            let residualSnapshot = null;
            let residualCount = 0;

            const originalFieldEvent =
                battle.fieldEvent;

            battle.fieldEvent = function(
                eventName,...args
            ) {
                const result =
                    originalFieldEvent.call(
                        this,eventName,...args
                    );

                if (eventName === "Residual") {
                    residualCount++;

                    residualSnapshot = {
                        own:comparable(
                            snapshot(own,"own")
                        ),
                        enemy:comparable(
                            snapshot(enemy,"enemy")
                        )
                    };
                }

                return result;
            };

            battle.makeChoices(
                "move 1","move 1"
            );

            assert.equal(residualCount,1);
            assert.ok(residualSnapshot);

            stats.comparisons++;

            try {
                assert.deepEqual(
                    residualSnapshot,
                    expectedState
                );

                const final =
                    comparable(
                        snapshot(
                            target,
                            scenario.side
                        )
                    );

                const residual =
                    residualSnapshot[
                        scenario.side
                    ];

                assert.equal(
                    final.embargo,
                    scenario.duration > 1
                );

                assert.equal(
                    final.duration,
                    scenario.duration > 1
                        ? scenario.duration-1
                        : null
                );

                stats.durationChecks++;

                if (scenario.duration === 1) {
                    stats.expirationChecks++;
                } else {
                    stats.remainingChecks++;
                }

                if (
                    scenario.category ===
                    "held_item_order"
                ) {
                    assert.equal(
                        final.hp,
                        scenario.hp
                    );

                    stats.itemOrderChecks++;
                }

                if (
                    scenario.category ===
                    "orb_order"
                ) {
                    const effectiveKlutz =
                        scenario.ability === "klutz" &&
                        !scenario.suppressAbility;

                    const expectedStatus =
                        scenario.duration === 1 &&
                        !effectiveKlutz
                            ? scenario.item ===
                                "flameorb"
                                ? "brn"
                                : "tox"
                            : "";

                    assert.equal(
                        final.status,
                        expectedStatus
                    );

                    assert.equal(
                        final.hp,
                        scenario.hp
                    );

                    stats.orbOrderChecks++;
                }

                if (
                    scenario.category ===
                    "berry_update"
                ) {
                    assert.equal(
                        residual.item,
                        scenario.item
                    );

                    assert.equal(
                        residual.hp,
                        scenario.hp
                    );

                    const effectiveKlutz =
                        scenario.ability === "klutz" &&
                        !scenario.suppressAbility;

                    const consumes =
                        scenario.duration === 1 &&
                        !effectiveKlutz;

                    const healing =
                        scenario.item ===
                        "sitrusberry"
                            ? Math.floor(
                                target.baseMaxhp/4
                            )
                            : 10;

                    assert.equal(
                        final.item,
                        consumes
                            ? ""
                            : scenario.item
                    );

                    assert.equal(
                        final.hp,
                        consumes
                            ? Math.min(
                                target.maxhp,
                                scenario.hp+healing
                            )
                            : scenario.hp
                    );

                    stats.berryUpdateChecks++;
                }

                if (
                    scenario.ability === "klutz"
                ) {
                    if (scenario.suppressAbility) {
                        stats.suppressedKlutzChecks++;
                    } else {
                        stats.klutzChecks++;
                    }
                }

                stats.matched++;

                recordCategory(
                    scenario.category,true
                );
            } catch(error) {
                stats.mismatched++;

                recordCategory(
                    scenario.category,false
                );

                if (failures.length < 8) {
                    failures.push({
                        scenario,
                        seed,
                        expected:expectedState,
                        actual:residualSnapshot,
                        message:error.message
                    });
                }
            }
        } catch(error) {
            stats.errors++;

            if (failures.length < 8) {
                failures.push({
                    scenario,
                    seed,
                    message:error.message
                });
            }
        } finally {
            if (
                battle &&
                typeof battle.destroy === "function"
            ) {
                battle.destroy();
            }
        }
    }
}

for (const [key,value] of Object.entries(stats)) {
    console.log(key+": "+value);
}

console.log(
    "Category results: "+
    JSON.stringify(categories)
);

if (failures.length) {
    console.log(
        "Failure details: "+
        JSON.stringify(failures)
    );
}

assert.equal(scenarios.length,64);
assert.equal(stats.battles,512);
assert.equal(stats.comparisons,512);
assert.equal(stats.errors,0);
assert.equal(stats.mismatched,0);
assert.equal(stats.matched,512);
assert.equal(stats.durationChecks,512);
assert.equal(stats.expirationChecks,160);
assert.equal(stats.remainingChecks,352);
assert.equal(stats.itemOrderChecks,144);
assert.equal(stats.orbOrderChecks,144);
assert.equal(stats.berryUpdateChecks,144);
assert.equal(stats.klutzChecks,144);
assert.equal(stats.suppressedKlutzChecks,144);
assert.equal(stats.immutabilityChecks,512);

console.log("EMBARGO_NATURAL_REFERENCE: PASS");
