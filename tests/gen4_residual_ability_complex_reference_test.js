"use strict";

const assert = require("node:assert/strict");
const {Battle,Teams} = require("pokemon-showdown");

const {
    collectAbilityResidualEvents,
    evaluateAbilityResidualSchedule
} = require("../src/gen4_residual_ability_schedule");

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

const {
    createOrbResidualEvents,
    resolveOrbResidualEvent
} = require("../src/gen4_residual_orb_event");

const {
    createRecoveryResidualEvents,
    resolveRecoveryResidualEvent
} = require("../src/gen4_residual_recovery_event");

const {
    createBindingResidualEvents,
    resolveBindingResidualEvent
} = require("../src/gen4_residual_binding_event");

const SIDES = ["own","enemy"];

const id = value => String(value ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g,"");

const scenarios = [
    {
        name:"shed_skin_burn_sand",
        weather:"sandstorm",
        own:{ability:"Shed Skin",status:"brn"}
    },
    {
        name:"shed_skin_poison_hail",
        weather:"hail",
        own:{ability:"Shed Skin",status:"psn"}
    },
    {
        name:"shed_skin_toxic_sand",
        weather:"sandstorm",
        own:{
            ability:"Shed Skin",
            status:"tox",
            toxicCounter:2
        }
    },
    {
        name:"shed_skin_burn_leftovers",
        own:{
            ability:"Shed Skin",
            status:"brn",
            item:"Leftovers"
        }
    },
    {
        name:"shed_skin_poison_leftovers_hail",
        weather:"hail",
        own:{
            ability:"Shed Skin",
            status:"psn",
            item:"Leftovers"
        }
    },
    {
        name:"shed_skin_toxic_black_sludge",
        own:{
            ability:"Shed Skin",
            status:"tox",
            item:"Black Sludge"
        }
    },
    {
        name:"shed_skin_flame_orb",
        own:{
            ability:"Shed Skin",
            status:"brn",
            item:"Flame Orb"
        }
    },
    {
        name:"shed_skin_toxic_orb",
        own:{
            ability:"Shed Skin",
            status:"tox",
            item:"Toxic Orb"
        }
    },
    {
        name:"shed_skin_weather_faint_reserve",
        weather:"sandstorm",
        own:{
            ability:"Shed Skin",
            status:"brn",
            hp:5
        }
    },
    {
        name:"shed_skin_weather_final_faint",
        weather:"hail",
        own:{
            ability:"Shed Skin",
            status:"psn",
            hp:5
        },
        ownBench:0
    },
    {
        name:"speed_boost_sand_leftovers",
        weather:"sandstorm",
        own:{
            ability:"Speed Boost",
            item:"Leftovers"
        }
    },
    {
        name:"speed_boost_burn",
        own:{
            ability:"Speed Boost",
            status:"brn"
        }
    },
    {
        name:"speed_boost_poison_hail",
        weather:"hail",
        own:{
            ability:"Speed Boost",
            status:"psn"
        }
    },
    {
        name:"speed_boost_status_faint_reserve",
        own:{
            ability:"Speed Boost",
            status:"brn",
            hp:5
        }
    },
    {
        name:"speed_boost_weather_faint_reserve",
        weather:"sandstorm",
        own:{
            ability:"Speed Boost",
            hp:5
        }
    },
    {
        name:"speed_boost_flame_orb",
        own:{
            ability:"Speed Boost",
            item:"Flame Orb"
        }
    },
    {
        name:"bad_dreams_leftovers",
        own:{ability:"Bad Dreams"},
        enemy:{status:"slp",item:"Leftovers"}
    },
    {
        name:"bad_dreams_hail",
        weather:"hail",
        own:{ability:"Bad Dreams"},
        enemy:{status:"slp"}
    },
    {
        name:"bad_dreams_sand_black_sludge",
        weather:"sandstorm",
        own:{ability:"Bad Dreams"},
        enemy:{status:"slp",item:"Black Sludge"}
    },
    {
        name:"bad_dreams_magic_guard",
        own:{ability:"Bad Dreams"},
        enemy:{
            ability:"Magic Guard",
            status:"slp"
        }
    },
    {
        name:"bad_dreams_final_faint",
        own:{ability:"Bad Dreams"},
        enemy:{status:"slp",hp:5},
        enemyBench:0
    },
    {
        name:"bad_dreams_faint_reserve",
        own:{ability:"Bad Dreams"},
        enemy:{status:"slp",hp:5}
    },
    {
        name:"bad_dreams_source_weather_faint",
        weather:"hail",
        own:{ability:"Bad Dreams",hp:5},
        enemy:{status:"slp"}
    },
    {
        name:"bad_dreams_source_burn_faint",
        own:{
            ability:"Bad Dreams",
            status:"brn",
            hp:5
        },
        enemy:{status:"slp"}
    },
    {
        name:"dream_shed_own_faster",
        own:{ability:"Bad Dreams",speedEV:252},
        enemy:{ability:"Shed Skin",status:"slp"}
    },
    {
        name:"dream_shed_enemy_faster",
        own:{ability:"Bad Dreams"},
        enemy:{
            ability:"Shed Skin",
            status:"slp",
            speedEV:252
        }
    },
    {
        name:"dream_shed_equal_speed",
        own:{ability:"Bad Dreams"},
        enemy:{ability:"Shed Skin",status:"slp"}
    },
    {
        name:"dream_shed_trick_room",
        trickRoom:true,
        own:{ability:"Bad Dreams",speedEV:252},
        enemy:{ability:"Shed Skin",status:"slp"}
    },
    {
        name:"dream_shed_weather_leftovers",
        weather:"sandstorm",
        own:{ability:"Bad Dreams",speedEV:252},
        enemy:{
            ability:"Shed Skin",
            status:"slp",
            item:"Leftovers"
        }
    },
    {
        name:"double_weather_final_faint",
        weather:"hail",
        own:{ability:"Speed Boost",hp:5},
        enemy:{ability:"Shed Skin",hp:5},
        ownBench:0,
        enemyBench:0
    },
    {
        name:"shed_skin_ingrain_burn",
        own:{ability:"Shed Skin",status:"brn"},
        ingrain:true
    },
    {
        name:"shed_skin_aqua_ring_poison",
        own:{ability:"Shed Skin",status:"psn"},
        aquaRing:true
    },
    {
        name:"shed_skin_big_root_recovery",
        own:{
            ability:"Shed Skin",
            status:"brn",
            item:"Big Root"
        },
        ingrain:true,
        aquaRing:true
    },
    {
        name:"shed_skin_leech_seed",
        own:{ability:"Shed Skin",status:"brn"},
        leechSeed:true
    },
    {
        name:"shed_skin_binding",
        own:{ability:"Shed Skin",status:"psn"},
        binding:true
    },
    {
        name:"shed_skin_full_combination",
        weather:"sandstorm",
        own:{
            ability:"Shed Skin",
            status:"tox",
            item:"Leftovers",
            toxicCounter:2
        },
        ingrain:true,
        aquaRing:true,
        leechSeed:true,
        binding:true
    },
    {
        name:"speed_boost_ingrain",
        own:{ability:"Speed Boost"},
        ingrain:true
    },
    {
        name:"speed_boost_aqua_ring_burn",
        own:{ability:"Speed Boost",status:"brn"},
        aquaRing:true
    },
    {
        name:"speed_boost_binding",
        own:{ability:"Speed Boost"},
        binding:true
    },
    {
        name:"speed_boost_leech_seed",
        own:{ability:"Speed Boost"},
        leechSeed:true
    },
    {
        name:"speed_boost_lethal_binding",
        own:{ability:"Speed Boost",hp:5},
        binding:true
    },
    {
        name:"speed_boost_lethal_seed",
        own:{ability:"Speed Boost",hp:5},
        leechSeed:true
    },
    {
        name:"bad_dreams_binding",
        own:{ability:"Bad Dreams"},
        enemy:{status:"slp"},
        binding:true,
        targetSide:"enemy"
    },
    {
        name:"bad_dreams_seed",
        own:{ability:"Bad Dreams"},
        enemy:{status:"slp"},
        leechSeed:true,
        targetSide:"enemy"
    },
    {
        name:"bad_dreams_ingrain",
        own:{ability:"Bad Dreams"},
        enemy:{status:"slp"},
        ingrain:true,
        targetSide:"enemy"
    },
    {
        name:"bad_dreams_aqua_ring",
        own:{ability:"Bad Dreams"},
        enemy:{status:"slp"},
        aquaRing:true,
        targetSide:"enemy"
    },
    {
        name:"bad_dreams_binding_final_faint",
        own:{ability:"Bad Dreams"},
        enemy:{status:"slp",hp:5},
        binding:true,
        targetSide:"enemy",
        enemyBench:0
    },
    {
        name:"bad_dreams_binding_reserve",
        own:{ability:"Bad Dreams"},
        enemy:{status:"slp",hp:5},
        binding:true,
        targetSide:"enemy"
    },
    {
        name:"bad_dreams_source_faint",
        weather:"hail",
        own:{ability:"Bad Dreams",hp:5},
        enemy:{status:"slp"},
        binding:true,
        targetSide:"enemy"
    },
    {
        name:"bad_dreams_shed_skin_binding",
        own:{ability:"Bad Dreams",speedEV:252},
        enemy:{ability:"Shed Skin",status:"slp"},
        binding:true,
        targetSide:"enemy"
    },
    {
        name:"bad_dreams_shed_skin_trick_room",
        trickRoom:true,
        own:{ability:"Bad Dreams",speedEV:252},
        enemy:{ability:"Shed Skin",status:"slp"},
        binding:true,
        targetSide:"enemy"
    },
    {
        name:"bad_dreams_magic_guard_binding",
        own:{ability:"Bad Dreams"},
        enemy:{ability:"Magic Guard",status:"slp"},
        binding:true,
        targetSide:"enemy"
    },
    {
        name:"bad_dreams_liquid_ooze_seed",
        own:{ability:"Bad Dreams"},
        enemy:{ability:"Liquid Ooze",status:"slp"},
        leechSeed:true,
        targetSide:"enemy"
    },
    {
        name:"bad_dreams_full_combination",
        weather:"hail",
        own:{ability:"Bad Dreams",speedEV:252},
        enemy:{
            ability:"Shed Skin",
            status:"slp",
            item:"Leftovers"
        },
        ingrain:true,
        aquaRing:true,
        leechSeed:true,
        binding:true,
        targetSide:"enemy"
    }
];

function setFor(name,options = {}) {
    return {
        name,
        species:options.species || "Blastoise",
        ability:options.ability || "Torrent",
        item:options.item || "",
        level:50,
        nature:"Hardy",
        moves:["Splash"],
        evs:{
            hp:0,atk:0,def:0,spa:0,spd:0,
            spe:options.speedEV || 0
        },
        ivs:{
            hp:31,atk:31,def:31,
            spa:31,spd:31,spe:31
        }
    };
}

function makeBattle(scenario,trial,index) {
    const battle = new Battle({
        formatid:"gen4customgame",
        seed:[
            6100+index,
            7200+trial,
            8300+index*32+trial,
            9400+trial
        ],
        send(){}
    });

    const ownBench = scenario.ownBench ?? 1;
    const enemyBench = scenario.enemyBench ?? 1;

    const ownTeam = [setFor("own-1",scenario.own)];
    const enemyTeam = [setFor("enemy-1",scenario.enemy)];

    if (ownBench) {
        ownTeam.push(setFor("own-2",{
            species:"Pikachu",
            ability:"Static"
        }));
    }

    if (enemyBench) {
        enemyTeam.push(setFor("enemy-2",{
            species:"Pikachu",
            ability:"Static"
        }));
    }

    battle.setPlayer("p1",{
        name:"Own",
        team:Teams.pack(ownTeam)
    });

    battle.setPlayer("p2",{
        name:"Enemy",
        team:Teams.pack(enemyTeam)
    });

    if (battle.requestState === "teampreview") {
        battle.makeChoices(
            ownBench ? "team 12" : "team 1",
            enemyBench ? "team 12" : "team 1"
        );
    }

    return battle;
}

function snapshot(p) {
    const volatiles = {};

    const binding = p.volatiles.partiallytrapped;

    if (binding) {
        volatiles.partiallytrapped = {
            active:true,
            move:id(binding.sourceEffect?.id),
            sourceSide:binding.source.side.id === "p1"
                ? "own" : "enemy",
            sourceMemberId:binding.source.name,
            duration:binding.duration,
            boundDivisor:binding.boundDivisor
        };
    }

    if (p.volatiles.ingrain) {
        volatiles.ingrain = true;
    }

    if (p.volatiles.aquaring) {
        volatiles.aquaring = true;
    }

    if (p.volatiles.leechseed) {
        volatiles.leechseed = {
            active:true,
            sourceSide:
                p.volatiles.leechseed.source.side.id === "p1"
                    ? "own" : "enemy"
        };
    }

    return {
        species:p.species.name,
        memberId:p.name,
        currentHP:p.hp,
        maxHP:p.maxhp,
        baseMaxHP:p.baseMaxhp,
        ability:id(p.ability),
        abilitySuppressed:p.ignoringAbility(),
        item:id(p.item),
        types:p.getTypes(),
        status:p.status === "fnt" ? "" : p.status,
        toxicCounter:p.statusState?.stage || 0,
        sleepState:p.status === "slp"
            ? {remaining:p.statusState.time}
            : null,
        active:p.isActive,
        activeTurns:p.activeTurns,
        fainted:p.fainted,
        boosts:{...p.boosts},
        volatiles
    };
}

function configure(p,options = {}) {
    p.hp = options.hp ?? 100;

    if (p.status) {
        p.clearStatus();
    }

    if (options.status) {
        assert.ok(
            p.setStatus(options.status),
            "Status setup failed: "+options.status
        );
    }

    if (options.status === "tox") {
        p.statusState.stage = options.toxicCounter || 0;
    }

    if (options.status === "slp") {
        p.statusState.time = 4;
        p.statusState.startTime = 4;
    }

    p.boosts.spe = 0;
}

function buildBaseEvents(state) {
    const events = [];
    const resolvers = new Map();

    function register(event,resolver) {
        assert.equal(resolvers.has(event.id),false);

        events.push({
            event,
            priority:0,
            effectOrder:0
        });

        resolvers.set(event.id,resolver);
    }

    if (state.field.weather !== "none") {
        register(
            createWeatherResidualEvent(),
            resolveWeatherResidualEvent
        );
    }

    for (const event of createRecoveryResidualEvents(SIDES)) {
        const v = state[event.side].volatiles;

        if (
            (event.subOrder === 1 && v.ingrain) ||
            (event.subOrder === 2 && v.aquaring) ||
            (event.subOrder === 5 && v.leechseed)
        ) {
            register(event,resolveRecoveryResidualEvent);
        }
    }

    for (const event of createBindingResidualEvents(SIDES)) {
        if (state[event.side].volatiles.partiallytrapped) {
            register(event,resolveBindingResidualEvent);
        }
    }

    for (const event of createHeldItemResidualEvents(SIDES)) {
        if (["leftovers","blacksludge"].includes(
            state[event.side].item
        )) {
            register(event,resolveHeldItemResidualEvent);
        }
    }

    for (const event of createStatusResidualEvents(SIDES)) {
        if (["brn","psn","tox"].includes(
            state[event.side].status
        )) {
            register(event,resolveStatusResidualEvent);
        }
    }

    for (const event of createOrbResidualEvents(SIDES)) {
        if (["flameorb","toxicorb"].includes(
            state[event.side].item
        )) {
            register(event,resolveOrbResidualEvent);
        }
    }

    return {events,resolvers};
}

function predict(state,scenario,speeds) {
    const {events,resolvers} = buildBaseEvents(state);

    const collected = collectAbilityResidualEvents(state);

    assert.equal(
        collected.status,
        "evaluated",
        JSON.stringify(collected)
    );

    const metadata = {};

    for (const event of collected.events) {
        metadata[event.id] = {
            priority:0,
            effectOrder:0
        };
    }

    const input = {
        state,
        ownBench:scenario.ownBench ?? 1,
        enemyBench:scenario.enemyBench ?? 1,
        baseEvents:events,
        abilityMetadata:metadata,
        speeds,
        trickRoom:!!scenario.trickRoom,
        speedEvidenceConfirmed:true,
        handlerMetadataConfirmed:true,
        coverageConfirmed:true,
        maxBranches:10000
    };

    const before = JSON.stringify(input);

    const result = evaluateAbilityResidualSchedule(
        input,
        context => {
            const resolver = resolvers.get(context.event.id);

            assert.ok(resolver);

            return resolver(context);
        }
    );

    assert.equal(JSON.stringify(input),before);

    return result;
}

function normalize(p) {
    return {
        hp:p.currentHP,
        item:id(p.item),
        status:p.currentHP === 0 ? "fnt" : p.status,
        toxicCounter:p.currentHP === 0
            ? 0
            : p.toxicCounter || 0,
        speedStage:p.currentHP === 0
            ? 0
            : p.boosts.spe
    };
}

function predictedSnapshot(outcome) {
    return {
        own:normalize(outcome.state.own),
        enemy:normalize(outcome.state.enemy),
        classification:outcome.classification,
        replacement:outcome.replacementRequired
    };
}

function actualSnapshot(battle,own,enemy) {
    const classification = !battle.ended
        ? "ongoing"
        : battle.winner === "Own"
            ? "win"
            : battle.winner === "Enemy"
                ? "loss"
                : "draw";

    return {
        own:normalize(snapshot(own)),
        enemy:normalize(snapshot(enemy)),
        classification,
        replacement:{
            own:!battle.ended && own.hp === 0,
            enemy:!battle.ended && enemy.hp === 0
        }
    };
}

function runScenario(scenario,trial,index) {
    const battle = makeBattle(scenario,trial,index < 30 ? index : index-30);

    try {
        const own = battle.p1.active[0];
        const enemy = battle.p2.active[0];

        assert.ok(own && enemy);

        // Establish an active turn.
        battle.makeChoices("move 1","move 1");

        assert.equal(battle.ended,false);

        configure(own,scenario.own);
        configure(enemy,scenario.enemy);

        const target = scenario.targetSide === "enemy"
            ? enemy : own;

        const source = target === own ? enemy : own;

        if (scenario.binding) {
            assert.ok(target.addVolatile(
                "partiallytrapped",
                source,
                battle.dex.moves.get("wrap")
            ));

            target.volatiles.partiallytrapped.duration = 4;
        }

        if (scenario.ingrain) {
            assert.ok(target.addVolatile(
                "ingrain",
                target,
                battle.dex.moves.get("ingrain")
            ));
        }

        if (scenario.aquaRing) {
            assert.ok(target.addVolatile(
                "aquaring",
                target,
                battle.dex.moves.get("aquaring")
            ));
        }

        if (scenario.leechSeed) {
            assert.ok(target.addVolatile(
                "leechseed",
                source,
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

        if (scenario.trickRoom) {
            assert.ok(battle.field.addPseudoWeather(
                "trickroom",
                own,
                battle.dex.moves.get("trickroom")
            ));
        }

        const state = {
            own:snapshot(own),
            enemy:snapshot(enemy),
            field:{
                weather:battle.field.weather || "none",
                weatherSuppressed:false
            }
        };

        const speeds = {
            own:own.getStat("spe"),
            enemy:enemy.getStat("spe")
        };

        const prediction = predict(state,scenario,speeds);

        if (prediction.status !== "evaluated") {
            return {
                status:"held",
                reason:prediction.reason,
                detail:prediction.detail
            };
        }

        assert.ok(
            Math.abs(prediction.probabilitySum-1)<1e-9
        );

        const start = battle.log.length;

        battle.makeChoices("move 1","move 1");

        const actual = actualSnapshot(battle,own,enemy);

        const possible = prediction.outcomes.map(
            predictedSnapshot
        );

        const matched = possible.some(
            candidate =>
                JSON.stringify(candidate) ===
                JSON.stringify(actual)
        );

        return {
            status:matched ? "matched" : "mismatched",
            actual,
            possible,
            speeds,
            log:matched ? [] : battle.log.slice(start)
        };
    }
    finally {
        battle.destroy();
    }
}

const totals = {
    battles:0,
    matched:0,
    mismatched:0,
    held:0,
    errors:0
};

const failures = [];
const trials = 32;

for (let index=0;index<scenarios.length;index++) {
    const scenario = scenarios[index];
    let matched = 0;
    let firstFailure = null;

    for (let trial=0;trial<trials;trial++) {
        totals.battles++;

        try {
            const result = runScenario(
                scenario,trial,index
            );

            totals[result.status]++;

            if (result.status === "matched") {
                matched++;
            }
            else if (!firstFailure) {
                firstFailure = {
                    scenario:scenario.name,
                    trial,
                    ...result
                };
            }
        }
        catch (error) {
            totals.errors++;

            if (!firstFailure) {
                firstFailure = {
                    scenario:scenario.name,
                    trial,
                    status:"error",
                    message:error.message
                };
            }
        }
    }

    if (firstFailure) {
        failures.push(firstFailure);

        console.log(
            "FAIL_GROUP "+
            scenario.name+" "+matched+"/"+trials
        );
    }
}

console.log("Scenarios: "+scenarios.length);
console.log("Battles: "+totals.battles);
console.log("Matched: "+totals.matched);
console.log("Mismatched: "+totals.mismatched);
console.log("Held: "+totals.held);
console.log("Errors: "+totals.errors);

if (failures.length) {
    console.log(
        "FIRST_FAILURE "+
        JSON.stringify(failures[0])
    );
}

const accepted =
    scenarios.length === 54 &&
    totals.battles === 1728 &&
    totals.matched === totals.battles &&
    failures.length === 0;

console.log(
    "COMPLEX_ABILITY_REFERENCE: "+
    (accepted ? "PASS" : "HELD")
);

process.exitCode = accepted ? 0 : 1;
