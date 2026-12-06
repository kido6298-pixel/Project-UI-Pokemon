"use strict";

const assert = require("node:assert/strict");

const {
    STATE_KEYS,
    projectBerryState,
    applyBerryState
} = require("../src/gen4_residual_update_projection");

const {
    evaluateBerryConsumption
} = require("../src/gen4_berry_consumption");

const {
    createEmbargoResidualEvents,
    resolveEmbargoResidualEvent
} = require("../src/gen4_residual_embargo_event");

let core = 0;
let roundTrips = 0;
let immutability = 0;

function pokemon(extra = {}) {
    return {
        species:"Blastoise",
        memberId:"own-1",
        currentHP:60,
        maxHP:154,
        baseMaxHP:154,
        types:["Water"],
        item:"sitrusberry",
        ability:"Torrent",
        nature:"Hardy",
        abilitySuppressed:false,
        itemSuppressed:false,
        embargo:false,
        gluttonyActive:false,
        status:"",
        toxicCounter:0,
        sleepState:null,
        confused:false,
        confusionState:null,
        boosts:{
            atk:0,def:0,spa:0,spd:0,spe:0,
            accuracy:0,evasion:0
        },
        focusEnergy:false,
        active:true,
        activeTurns:2,
        fainted:false,
        volatiles:{},
        ...extra
    };
}

function test(name,fn) {
    try {
        fn();
        core++;
    } catch (error) {
        console.error("FAIL: "+name);
        throw error;
    }
}

function projected(p) {
    const original = structuredClone(p);
    const result = projectBerryState(p);

    assert.equal(
        result.status,"evaluated",
        JSON.stringify(result)
    );

    assert.deepEqual(p,original);
    immutability++;

    return result.state;
}

function applied(p,state) {
    const original = structuredClone(p);
    const originalState = structuredClone(state);

    const result = applyBerryState(p,state);

    assert.equal(
        result.status,"evaluated",
        JSON.stringify(result)
    );

    assert.deepEqual(p,original);
    assert.deepEqual(state,originalState);
    immutability++;

    assert.deepEqual(
        projected(result.state),
        state
    );

    roundTrips++;

    return result.state;
}

function consume(p) {
    const state = projected(p);

    const result = evaluateBerryConsumption({
        state,
        boundary:"update",
        externalConsumptionBlocked:false,
        externalBoostInteraction:false,
        confusionResolution:"resolve"
    });

    assert.equal(
        result.status,"evaluated",
        JSON.stringify(result)
    );

    return result.outcomes.map(branch => ({
        probability:branch.probability,
        pokemon:applied(p,branch.state)
    }));
}

test("exact projection keys",()=>{
    assert.equal(STATE_KEYS.length,17);

    assert.deepEqual(
        Object.keys(projected(pokemon())).sort(),
        [...STATE_KEYS].sort()
    );
});

test("unchanged round trip",()=>{
    const p = pokemon();

    assert.deepEqual(
        applied(p,projected(p)),
        p
    );
});

test("recovery berry",()=>{
    const p = pokemon();
    const branches = consume(p);

    assert.equal(branches.length,1);
    assert.equal(branches[0].pokemon.currentHP,98);
    assert.equal(branches[0].pokemon.item,"");
});

test("config synchronization",()=>{
    const p = pokemon({
        config:{
            curHP:60,
            item:"Sitrus Berry",
            status:"",
            ability:"Torrent",
            customValue:123
        }
    });

    const next = consume(p)[0].pokemon;

    assert.equal(next.config.curHP,98);
    assert.equal(next.config.item,"");
    assert.equal(next.config.customValue,123);
});

test("unrelated fields preserved",()=>{
    const p = pokemon({
        customMetadata:{value:[1,2,3]},
        volatiles:{
            ingrain:{active:true},
            partiallytrapped:{
                active:true,
                duration:3,
                move:"wrap",
                sourceSide:"enemy",
                sourceMemberId:"enemy-1",
                boundDivisor:16
            }
        }
    });

    const next = consume(p)[0].pokemon;

    assert.deepEqual(next.volatiles,p.volatiles);
    assert.deepEqual(
        next.customMetadata,p.customMetadata
    );

    assert.equal(next.memberId,p.memberId);
    assert.equal(next.species,p.species);
    assert.equal(next.activeTurns,p.activeTurns);
});

test("toxic cure",()=>{
    const p = pokemon({
        item:"pechaberry",
        status:"tox",
        toxicCounter:4
    });

    const next = consume(p)[0].pokemon;

    assert.equal(next.status,"");
    assert.equal(next.toxicCounter,0);
    assert.equal(next.item,"");
});

test("sleep cure",()=>{
    const p = pokemon({
        item:"chestoberry",
        status:"slp",
        sleepState:{time:2}
    });

    const next = consume(p)[0].pokemon;

    assert.equal(next.status,"");
    assert.equal(next.sleepState,null);
});

test("confusion cure",()=>{
    const p = pokemon({
        item:"persimberry",
        confused:true,
        confusionState:{time:3},
        volatiles:{
            confusion:{active:true,time:3}
        }
    });

    const next = consume(p)[0].pokemon;

    assert.equal(next.confused,false);
    assert.equal(next.confusionState,null);
    assert.equal(
        Object.hasOwn(next.volatiles,"confusion"),
        false
    );
});

test("Lum dual cure",()=>{
    const p = pokemon({
        item:"lumberry",
        status:"tox",
        toxicCounter:3,
        confused:true,
        confusionState:{time:2},
        volatiles:{
            confusion:{active:true,time:2}
        }
    });

    const next = consume(p)[0].pokemon;

    assert.equal(next.status,"");
    assert.equal(next.toxicCounter,0);
    assert.equal(next.confused,false);
});

test("new flavor berry confusion",()=>{
    const branches = consume(pokemon({
        item:"figyberry",
        nature:"Bold"
    }));

    assert.equal(branches.length,4);

    assert.deepEqual(
        branches.map(
            b=>b.pokemon.confusionState.time
        ).sort(),
        [2,3,4,5]
    );

    for (const branch of branches) {
        assert.equal(branch.probability,0.25);
        assert.equal(branch.pokemon.confused,true);
        assert.equal(
            branch.pokemon.volatiles.confusion.time,
            branch.pokemon.confusionState.time
        );
    }
});

test("fixed stat berry",()=>{
    const next = consume(pokemon({
        currentHP:30,
        item:"liechiberry"
    }))[0].pokemon;

    assert.equal(next.boosts.atk,1);
    assert.equal(next.item,"");
});

test("Starf branching",()=>{
    const branches = consume(pokemon({
        currentHP:30,
        item:"starfberry"
    }));

    assert.equal(branches.length,5);

    for (const branch of branches) {
        assert.equal(branch.probability,0.2);

        assert.equal(
            Object.values(branch.pokemon.boosts)
                .reduce((a,b)=>a+b,0),
            2
        );
    }
});

test("Lansat focus energy",()=>{
    const next = consume(pokemon({
        currentHP:30,
        item:"lansatberry"
    }))[0].pokemon;

    assert.equal(next.focusEnergy,true);
    assert.equal(
        next.volatiles.focusenergy.active,
        true
    );
});

test("active embargo",()=>{
    const p = pokemon({
        embargo:true,
        volatiles:{
            embargo:{active:true,duration:2}
        }
    });

    const next = consume(p)[0].pokemon;

    assert.equal(next.item,"sitrusberry");
    assert.equal(next.currentHP,60);
});

test("embargo expiration enables berry",()=>{
    const p = pokemon({
        embargo:true,
        volatiles:{
            embargo:{active:true,duration:1}
        }
    });

    const state = {
        own:p,
        enemy:pokemon({memberId:"enemy-1"}),
        field:{weather:"none"}
    };

    const event = createEmbargoResidualEvents(
        ["own","enemy"]
    )[0];

    const result = resolveEmbargoResidualEvent({
        event,state
    });

    assert.equal(result.status,"evaluated");

    const after = result.outcomes[0].state.own;

    assert.equal(after.embargo,false);

    const next = consume(after)[0].pokemon;

    assert.equal(next.item,"");
    assert.equal(next.currentHP,98);
});

test("independent item suppression",()=>{
    const next = consume(pokemon({
        itemSuppressed:true
    }))[0].pokemon;

    assert.equal(next.item,"sitrusberry");
    assert.equal(next.currentHP,60);
});

test("suppressed Klutz",()=>{
    const next = consume(pokemon({
        ability:"Klutz",
        abilitySuppressed:true,
        volatiles:{
            gastroacid:{active:true}
        }
    }))[0].pokemon;

    assert.equal(next.item,"");
    assert.equal(next.currentHP,98);
    assert.equal(next.ability,"Klutz");
    assert.equal(next.abilitySuppressed,true);
});

test("missing required fields",()=>{
    for (const key of STATE_KEYS) {
        const p = pokemon();
        delete p[key];

        assert.equal(
            projectBerryState(p).status,
            "held",
            key
        );
    }
});

test("unknown flags",()=>{
    for (const key of [
        "abilitySuppressed",
        "itemSuppressed",
        "embargo",
        "gluttonyActive",
        "confused",
        "focusEnergy"
    ]) {
        for (const value of [null,"unknown",0]) {
            assert.equal(
                projectBerryState(
                    pokemon({[key]:value})
                ).status,
                "held"
            );
        }
    }
});

test("config conflict",()=>{
    for (const config of [
        {curHP:61},
        {item:"leftovers"},
        {status:"brn"},
        {ability:"Klutz"},
        {nature:"Bold"}
    ]) {
        assert.equal(
            projectBerryState(
                pokemon({config})
            ).status,
            "held"
        );
    }
});

test("volatile conflicts",()=>{
    for (const key of [
        "embargo",
        "gastroacid",
        "confusion",
        "focusenergy"
    ]) {
        assert.equal(
            projectBerryState(pokemon({
                volatiles:{
                    [key]:{active:true}
                }
            })).status,
            "held"
        );
    }
});

test("unknown embargo duration",()=>{
    for (const value of [
        undefined,
        true,
        {active:true},
        {active:true,duration:0},
        {active:true,duration:6}
    ]) {
        assert.equal(
            projectBerryState(pokemon({
                embargo:true,
                volatiles:{embargo:value}
            })).status,
            "held"
        );
    }
});

test("confusion counter conflict",()=>{
    assert.equal(
        projectBerryState(pokemon({
            confused:true,
            confusionState:{time:3},
            volatiles:{
                confusion:{active:true,time:2}
            }
        })).status,
        "held"
    );
});

test("immutable fields protected",()=>{
    const p = pokemon();

    for (const [key,value] of [
        ["maxHP",155],
        ["baseMaxHP",155],
        ["ability","Klutz"],
        ["nature","Bold"],
        ["abilitySuppressed",true],
        ["itemSuppressed",true],
        ["embargo",true],
        ["gluttonyActive",true]
    ]) {
        const state = projected(p);
        state[key] = value;

        assert.equal(
            applyBerryState(p,state).status,
            "held"
        );
    }
});

test("fainted cannot recover",()=>{
    const p = pokemon({
        currentHP:0,
        fainted:true
    });

    const state = projected(p);
    state.currentHP = 10;

    assert.equal(
        applyBerryState(p,state).status,
        "held"
    );
});

test("fainted unchanged preserved",()=>{
    const p = pokemon({
        currentHP:0,
        fainted:true
    });

    assert.deepEqual(
        applied(p,projected(p)),
        p
    );
});

test("invalid item replacement",()=>{
    const p = pokemon();
    const state = projected(p);
    state.item = "leftovers";

    assert.equal(
        applyBerryState(p,state).status,
        "held"
    );
});

test("invalid status application",()=>{
    const p = pokemon();
    const state = projected(p);
    state.status = "brn";

    assert.equal(
        applyBerryState(p,state).status,
        "held"
    );
});

test("authorization boundaries",()=>{
    const p = pokemon();
    const result = projectBerryState(p);

    for (const key of [
        "liveStateMutationApplied",
        "executionAuthorized",
        "formalEvidenceAuthorized",
        "productionSelectionAuthorized",
        "naturalTriggerTimingCalculated",
        "turnOutcomeCalculated",
        "battleResultCalculated"
    ]) {
        assert.equal(result[key],false);
    }

    assert.equal(result.diagnosticOnly,true);
});

assert.equal(core,29);

let deterministic = 0;

const baseline = consume(pokemon({
    item:"figyberry",
    nature:"Bold"
}));

for (let i=0;i<300;i++) {
    assert.deepEqual(
        consume(pokemon({
            item:"figyberry",
            nature:"Bold"
        })),
        baseline
    );

    deterministic++;
}

console.log("Core tests: "+core+"/"+core+" PASS");
console.log("State round trips: "+roundTrips+" PASS");
console.log("Input immutability: "+immutability+" PASS");
console.log("Deterministic checks: "+deterministic+"/300 PASS");
console.log("RESIDUAL_UPDATE_PROJECTION_TEST: PASS");
