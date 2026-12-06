"use strict";

const assert = require("node:assert/strict");

const {
    predictEndTurnV06
} = require("../src/end_turn_v06");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

const {
    createStatusResidualEvents,
    resolveStatusResidualEvent
} = require("../src/gen4_residual_status_event");

const {
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
} = require("../src/gen4_residual_item_event");

const {
    createOrbResidualEvents,
    resolveOrbResidualEvent
} = require("../src/gen4_residual_orb_event");

function pokemon(options = {}) {
    return {
        species:"Blastoise",
        currentHP:100,
        maxHP:154,
        ability:"torrent",
        item:"",
        status:"",
        toxicCounter:0,
        ...options
    };
}

function evaluate(
    own = {},
    enemy = {},
    options = {}
) {
    const order =
        options.order ?? ["own","enemy"];

    const schedule = [];

    if (options.includeItem) {
        schedule.push(
            ...createHeldItemResidualEvents(order)
        );
    }

    if (options.includeStatus) {
        schedule.push(
            ...createStatusResidualEvents(order)
        );
    }

    schedule.push(
        ...createOrbResidualEvents(order)
    );

    return evaluateResidualSchedule({
        own:pokemon(own),
        enemy:pokemon(enemy),
        ownBench:options.ownBench ?? 0,
        enemyBench:options.enemyBench ?? 0,
        field:{
            weather:"none",
            ...options.field
        },
        schedule
    },args => {
        if (
            args.event.id.startsWith(
                "held_item_residual_"
            )
        ) {
            return resolveHeldItemResidualEvent(
                args
            );
        }

        if (
            args.event.id.startsWith(
                "status_residual_"
            )
        ) {
            return resolveStatusResidualEvent(
                args
            );
        }

        return resolveOrbResidualEvent(args);
    });
}

let passed = 0;

function test(name,fn) {
    fn();
    passed++;
    console.log("PASS:",name);
}

function evaluated(result) {
    assert.equal(result.status,"evaluated");
    assert.equal(result.probabilitySum,1);
    return result.outcomes[0];
}

function ownState(result) {
    return evaluated(result).state.own;
}

function status(result,expected,hp = 100) {
    const p = ownState(result);
    assert.equal(p.status,expected);
    assert.equal(p.currentHP,hp);
    return p;
}

test("no item",() => {
    status(evaluate(),"");
});

test("flame orb activation",() => {
    const p = status(evaluate({
        item:"flameorb"
    }),"brn");

    assert.equal(p.item,"flameorb");
});

test("toxic orb activation",() => {
    const p = status(evaluate({
        item:"toxicorb"
    }),"tox");

    assert.equal(p.toxicCounter,0);
    assert.equal(p.item,"toxicorb");
});

test("existing status is preserved",() => {
    for (const existing of [
        "brn","psn","tox","par","slp","frz"
    ]) {
        status(evaluate({
            item:"flameorb",
            status:existing
        }),existing);

        status(evaluate({
            item:"toxicorb",
            status:existing
        }),existing);
    }
});

test("existing toxic counter is preserved",() => {
    const p = status(evaluate({
        item:"flameorb",
        status:"tox",
        toxicCounter:5
    }),"tox");

    assert.equal(p.toxicCounter,5);
});

test("fire type immunity",() => {
    status(evaluate({
        species:"Arcanine",
        ability:"intimidate",
        item:"flameorb"
    }),"");
});

test("poison type immunity",() => {
    status(evaluate({
        species:"Weezing",
        ability:"levitate",
        item:"toxicorb"
    }),"");
});

test("steel type immunity",() => {
    status(evaluate({
        species:"Metagross",
        ability:"clearbody",
        item:"toxicorb"
    }),"");
});

test("water veil immunity",() => {
    status(evaluate({
        species:"Wailord",
        ability:"waterveil",
        item:"flameorb"
    }),"");
});

test("immunity ability",() => {
    status(evaluate({
        species:"Snorlax",
        ability:"immunity",
        item:"toxicorb"
    }),"");
});

test("leaf guard in sunlight",() => {
    for (const item of [
        "flameorb","toxicorb"
    ]) {
        status(evaluate({
            species:"Tangrowth",
            ability:"leafguard",
            item
        },{},{
            field:{weather:"sun"}
        }),"");
    }
});

test("leaf guard without sunlight",() => {
    status(evaluate({
        species:"Tangrowth",
        ability:"leafguard",
        item:"toxicorb"
    }),"tox");
});

test("cloud nine suppresses leaf guard",() => {
    status(evaluate({
        species:"Tangrowth",
        ability:"leafguard",
        item:"toxicorb"
    },{
        species:"Golduck",
        ability:"cloudnine"
    },{
        field:{weather:"sun"}
    }),"tox");
});

test("air lock suppresses leaf guard",() => {
    status(evaluate({
        species:"Tangrowth",
        ability:"leafguard",
        item:"flameorb"
    },{
        species:"Rayquaza",
        ability:"airlock"
    },{
        field:{weather:"sun"}
    }),"brn");
});

test("fainted cloud nine cannot suppress",() => {
    status(evaluate({
        species:"Tangrowth",
        ability:"leafguard",
        item:"toxicorb"
    },{
        species:"Golduck",
        ability:"cloudnine",
        currentHP:0
    },{
        enemyBench:1,
        field:{weather:"sun"}
    }),"");
});

test("explicit weather suppression",() => {
    status(evaluate({
        species:"Tangrowth",
        ability:"leafguard",
        item:"toxicorb"
    },{},{
        field:{
            weather:"sun",
            weatherSuppressed:true
        }
    }),"tox");
});

test("magic guard allows burn",() => {
    status(evaluate({
        species:"Clefable",
        ability:"magicguard",
        item:"flameorb"
    }),"brn");
});

test("magic guard allows toxic",() => {
    status(evaluate({
        species:"Clefable",
        ability:"magicguard",
        item:"toxicorb"
    }),"tox");
});

test("poison heal allows toxic",() => {
    status(evaluate({
        species:"Breloom",
        ability:"poisonheal",
        item:"toxicorb"
    }),"tox");
});

test("klutz suppresses orb",() => {
    status(evaluate({
        species:"Lopunny",
        ability:"klutz",
        item:"flameorb"
    }),"");
});

test("embargo suppresses orb",() => {
    status(evaluate({
        item:"toxicorb",
        embargo:true
    }),"");
});

test("explicit item suppression",() => {
    status(evaluate({
        item:"flameorb",
        itemSuppressed:true
    }),"");
});

test("unknown suppression holds",() => {
    assert.equal(evaluate({
        item:"flameorb",
        itemSuppressed:"unknown"
    }).status,"held");
});

test("unknown item holds",() => {
    assert.equal(evaluate({
        item:undefined
    }).status,"held");
});

test("unknown item evidence holds",() => {
    assert.equal(evaluate({
        item:"toxicorb",
        itemKnown:false
    }).status,"held");
});

test("item conflict holds",() => {
    assert.equal(evaluate({
        item:"flameorb",
        config:{item:"toxicorb"}
    }).status,"held");
});

test("unknown ability holds",() => {
    assert.equal(evaluate({
        item:"toxicorb",
        ability:""
    }).status,"held");
});

test("confirmed ability suppression is evaluated",() => {
    assert.equal(evaluate({
        item:"toxicorb",
        abilitySuppressed:true
    }).status,"evaluated");
});

test("unknown ability suppression holds",() => {
    for (const value of [null,"unknown"]) {
        assert.equal(evaluate({
            item:"toxicorb",
            abilitySuppressed:value
        }).status,"held");
    }
});

test("unknown status holds",() => {
    assert.equal(evaluate({
        item:"flameorb",
        statusKnown:false
    }).status,"held");
});

test("status conflict holds",() => {
    assert.equal(evaluate({
        item:"flameorb",
        status:"",
        config:{status:"par"}
    }).status,"held");
});

test("unknown weather holds",() => {
    assert.equal(evaluate({
        item:"toxicorb"
    },{},{
        field:{weather:"unknown"}
    }).status,"held");
});

test("weather expiration holds",() => {
    assert.equal(evaluate({
        item:"toxicorb"
    },{},{
        field:{
            weather:"sun",
            weatherExpiresThisTurn:true
        }
    }).status,"held");
});

test("external status prevention holds",() => {
    assert.equal(evaluate({
        item:"toxicorb",
        statusPrevention:true
    }).status,"held");
});

test("invalid effective types hold",() => {
    assert.equal(evaluate({
        item:"flameorb",
        types:["Fairy"]
    }).status,"held");
});

test("unsupported berry holds",() => {
    assert.equal(evaluate({
        item:"custapberry"
    }).status,"held");
});

test("effective fire type immunity",() => {
    status(evaluate({
        item:"flameorb",
        types:["Fire"]
    }),"");
});

test("fainted active cannot activate orb",() => {
    status(evaluate({
        item:"toxicorb",
        currentHP:0
    },{},{
        ownBench:1
    }),"",0);
});

test("new burn causes no same turn damage",() => {
    status(evaluate({
        item:"flameorb"
    },{},{
        includeStatus:true
    }),"brn");
});

test("new toxic causes no same turn damage",() => {
    const p = status(evaluate({
        item:"toxicorb"
    },{},{
        includeStatus:true
    }),"tox");

    assert.equal(p.toxicCounter,0);
});

test("next turn burn damage",() => {
    status(evaluate({
        item:"flameorb",
        status:"brn"
    },{},{
        includeStatus:true
    }),"brn",81);
});

test("next turn toxic damage",() => {
    const p = status(evaluate({
        item:"toxicorb",
        status:"tox",
        toxicCounter:0
    },{},{
        includeStatus:true
    }),"tox",91);

    assert.equal(p.toxicCounter,1);
});

test("poison heal begins on next turn",() => {
    const initial = {
        species:"Breloom",
        ability:"poisonheal",
        item:"toxicorb"
    };

    status(evaluate(initial,{},{
        includeStatus:true
    }),"tox",100);

    status(evaluate({
        ...initial,
        status:"tox"
    },{},{
        includeStatus:true
    }),"tox",119);
});

test("both orbs activate",() => {
    const r = evaluate({
        item:"flameorb"
    },{
        item:"toxicorb"
    },{
        includeItem:true,
        includeStatus:true
    });

    const o = evaluated(r);

    assert.equal(o.state.own.status,"brn");
    assert.equal(o.state.enemy.status,"tox");
    assert.equal(o.state.own.currentHP,100);
    assert.equal(o.state.enemy.currentHP,100);
});

test("terminal status damage prevents later orb",() => {
    const r = evaluate({
        item:"flameorb",
        status:"brn",
        currentHP:1
    },{
        item:"toxicorb"
    },{
        includeStatus:true
    });

    const o = evaluated(r);

    assert.equal(o.state.own.currentHP,0);
    assert.equal(o.state.enemy.status,"");
    assert.equal(o.classification,"loss");
});

test("config status synchronization",() => {
    const p = status(evaluate({
        item:"toxicorb",
        config:{
            ability:"torrent",
            item:"toxicorb",
            status:"",
            curHP:100
        }
    }),"tox");

    assert.equal(p.config.status,"tox");
    assert.equal(p.config.toxicCounter,0);
    assert.equal(p.config.curHP,100);
    assert.equal(p.config.item,"toxicorb");
});

test("unrelated weather effects are isolated",() => {
    status(evaluate({
        species:"Toxicroak",
        ability:"dryskin",
        item:"flameorb"
    },{},{
        field:{weather:"sun"}
    }),"brn",100);
});

test("invalid event order rejected",() => {
    assert.throws(
        () => createOrbResidualEvents(
            ["own","own"]
        ),
        /Invalid orb event order/
    );
});

test("input immutability",() => {
    const input = {
        event:createOrbResidualEvents(
            ["own","enemy"]
        )[0],
        state:{
            own:pokemon({
                item:"toxicorb"
            }),
            enemy:pokemon(),
            field:{weather:"none"}
        }
    };

    const before = structuredClone(input);

    resolveOrbResidualEvent(input);

    assert.deepEqual(input,before);
});

test("diagnostic authorization boundaries",() => {
    const r = evaluate({
        item:"toxicorb"
    });

    evaluated(r);

    assert.equal(r.diagnosticOnly,true);
    assert.equal(r.executionAuthorized,false);
    assert.equal(r.formalEvidenceAuthorized,false);
    assert.equal(r.productionSelectionAuthorized,false);
    assert.equal(r.battleResultCalculated,false);
    assert.equal(r.residualCalculated,false);
});

console.log("\n=== EXISTING HELPER COMPARISON ===");

let comparisons = 0;

for (const maxHP of [
    100,131,154,155,170,714
]) {
    for (const item of [
        "flameorb","toxicorb"
    ]) {
        for (const types of [
            ["Water"],
            ["Fire"],
            ["Poison"],
            ["Steel"],
            ["Water","Poison"]
        ]) {
            for (const ability of [
                "torrent",
                "magicguard",
                "poisonheal",
                "waterveil",
                "immunity",
                "leafguard"
            ]) {
                const p = pokemon({
                    maxHP,
                    currentHP:100,
                    item,
                    types,
                    ability
                });

                const existing =
                    predictEndTurnV06(
                        p,{weather:"none"}
                    );

                const result = ownState(
                    evaluate(p)
                );

                assert.equal(
                    result.status || "",
                    existing.outcomes[0]
                        .state.status || ""
                );

                assert.equal(
                    result.currentHP,
                    100
                );

                assert.equal(
                    result.item,item
                );

                comparisons++;
            }
        }
    }
}

assert.equal(comparisons,360);

console.log(
    "Existing helper comparisons:",
    comparisons + "/360 PASS"
);

const baseline = evaluate({
    item:"flameorb"
},{
    item:"toxicorb"
},{
    includeItem:true,
    includeStatus:true
});

for (let i = 0; i < 300; i++) {
    assert.deepEqual(
        evaluate({
            item:"flameorb"
        },{
            item:"toxicorb"
        },{
            includeItem:true,
            includeStatus:true
        }),
        baseline
    );
}

console.log("\n=== ORB EVENT SUMMARY ===");
console.log("Core tests:",passed + " PASS");
console.log("Deterministic checks: 300/300 PASS");
console.log("ORB EVENT ADAPTER: COMPLETE");
