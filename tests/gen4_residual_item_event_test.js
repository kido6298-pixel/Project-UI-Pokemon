"use strict";

const assert = require("node:assert/strict");

const {
    predictEndTurnV06
} = require("../src/end_turn_v06");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

const {
    createWeatherResidualEvent,
    resolveWeatherResidualEvent
} = require("../src/gen4_residual_weather_event");

const {
    createStatusResidualEvents,
    resolveStatusResidualEvent
} = require("../src/gen4_residual_status_event");

const {
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
} = require("../src/gen4_residual_item_event");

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

    if (options.weather) {
        schedule.push(
            createWeatherResidualEvent()
        );
    }

    schedule.push(
        ...createHeldItemResidualEvents(order)
    );

    if (options.includeStatus) {
        schedule.push(
            ...createStatusResidualEvents(order)
        );
    }

    return evaluateResidualSchedule({
        own:pokemon(own),
        enemy:pokemon(enemy),
        ownBench:options.ownBench ?? 0,
        enemyBench:options.enemyBench ?? 0,
        field:{
            weather:options.weather ?? "none",
            ...options.field
        },
        schedule
    },args => {
        if (
            args.event.id ===
            "weather_residual"
        ) {
            return resolveWeatherResidualEvent(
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

        return resolveHeldItemResidualEvent(
            args
        );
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

function hp(result,own,enemy = 100) {
    evaluated(result);
    assert.equal(result.expectedOwnHP,own);
    assert.equal(result.expectedEnemyHP,enemy);
}

test("no held item",() => {
    hp(evaluate(),100);
});

test("leftovers recovery",() => {
    hp(evaluate({item:"leftovers"}),109);
});

test("leftovers full HP cap",() => {
    hp(evaluate({
        item:"leftovers",
        currentHP:150
    }),154);
});

test("leftovers minimum recovery",() => {
    hp(evaluate({
        item:"leftovers",
        currentHP:1,
        maxHP:10
    }),2);
});

test("black sludge poison recovery",() => {
    hp(evaluate({
        species:"Weezing",
        ability:"levitate",
        item:"blacksludge"
    }),109);
});

test("black sludge non poison damage",() => {
    hp(evaluate({
        item:"blacksludge"
    }),81);
});

test("black sludge magic guard immunity",() => {
    hp(evaluate({
        species:"Clefable",
        ability:"magicguard",
        item:"blacksludge"
    }),100);
});

test("leftovers magic guard recovery",() => {
    hp(evaluate({
        species:"Clefable",
        ability:"magicguard",
        item:"leftovers"
    }),109);
});

test("black sludge effective poison type",() => {
    hp(evaluate({
        types:["Poison"],
        item:"blacksludge"
    }),109);
});

test("klutz suppresses leftovers",() => {
    hp(evaluate({
        species:"Lopunny",
        ability:"klutz",
        item:"leftovers"
    }),100);
});

test("klutz suppresses black sludge",() => {
    hp(evaluate({
        species:"Lopunny",
        ability:"klutz",
        item:"blacksludge"
    }),100);
});

test("embargo suppresses held item",() => {
    hp(evaluate({
        item:"leftovers",
        embargo:true
    }),100);
});

test("explicit item suppression",() => {
    hp(evaluate({
        item:"blacksludge",
        itemSuppressed:true
    }),100);
});

test("unknown suppression holds",() => {
    assert.equal(
        evaluate({
            item:"leftovers",
            itemSuppressed:"unknown"
        }).status,
        "held"
    );
});

test("unknown item holds",() => {
    assert.equal(
        evaluate({
            item:undefined
        }).status,
        "held"
    );
});

test("unknown item evidence holds",() => {
    assert.equal(
        evaluate({
            item:"leftovers",
            itemKnown:false
        }).status,
        "held"
    );
});

test("item conflict holds",() => {
    assert.equal(
        evaluate({
            item:"leftovers",
            config:{item:"blacksludge"}
        }).status,
        "held"
    );
});

test("unsupported berry holds",() => {
    assert.equal(
        evaluate({
            item:"custapberry"
        }).status,
        "held"
    );
});

test("unknown ability holds",() => {
    assert.equal(
        evaluate({
            item:"leftovers",
            ability:""
        }).status,
        "held"
    );
});

test("confirmed ability suppression is evaluated",() => {
    assert.equal(
        evaluate({
            item:"leftovers",
            abilitySuppressed:true
        }).status,
        "evaluated"
    );
});

test("unknown ability suppression holds",() => {
    for (const value of [null,"unknown"]) {
        assert.equal(
            evaluate({
                item:"leftovers",
                abilitySuppressed:value
            }).status,
            "held"
        );
    }
});

test("heal block interaction holds",() => {
    assert.equal(
        evaluate({
            item:"leftovers",
            healBlock:true
        }).status,
        "held"
    );
});

test("invalid effective type holds",() => {
    assert.equal(
        evaluate({
            item:"blacksludge",
            types:["Fairy"]
        }).status,
        "held"
    );
});

test("held item does not apply status damage",() => {
    const r = evaluate({
        item:"leftovers",
        status:"brn"
    });

    hp(r,109);

    assert.equal(
        r.outcomes[0].state.own.status,
        "brn"
    );
});

test("held item precedes burn",() => {
    hp(evaluate({
        item:"leftovers",
        status:"brn"
    },{},{
        includeStatus:true
    }),90);
});

test("weather precedes held item",() => {
    hp(evaluate({
        item:"leftovers"
    },{},{
        weather:"sandstorm"
    }),100,91);
});

test("weather faint prevents recovery",() => {
    const r = evaluate({
        item:"leftovers",
        currentHP:5
    },{},{
        weather:"sandstorm"
    });

    hp(r,0,91);
    assert.equal(r.lossChance,1);
});

test("weather item and status sequence",() => {
    hp(evaluate({
        item:"leftovers",
        status:"brn"
    },{},{
        weather:"sandstorm",
        includeStatus:true
    }),81,91);
});

test("held item can prevent burn faint",() => {
    const r = evaluate({
        item:"leftovers",
        currentHP:15,
        status:"brn"
    },{},{
        includeStatus:true
    });

    hp(r,5);
    assert.equal(r.ongoingChance,1);
});

test("black sludge own first terminal",() => {
    const r = evaluate({
        item:"blacksludge",
        currentHP:5
    },{
        item:"blacksludge",
        currentHP:5
    });

    hp(r,0,5);
    assert.equal(r.lossChance,1);
});

test("black sludge enemy first terminal",() => {
    const r = evaluate({
        item:"blacksludge",
        currentHP:5
    },{
        item:"blacksludge",
        currentHP:5
    },{
        order:["enemy","own"]
    });

    hp(r,5,0);
    assert.equal(r.winChance,1);
});

test("black sludge double faint with reserves",() => {
    const r = evaluate({
        item:"blacksludge",
        currentHP:5
    },{
        item:"blacksludge",
        currentHP:5
    },{
        ownBench:1,
        enemyBench:1
    });

    hp(r,0,0);

    assert.deepEqual(
        r.outcomes[0].replacementRequired,
        {own:true,enemy:true}
    );
});

test("fainted active cannot recover",() => {
    hp(evaluate({
        currentHP:0,
        item:"leftovers"
    },{},{
        ownBench:1
    }),0);
});

test("orb activation is not applied",() => {
    for (const item of [
        "flameorb","toxicorb"
    ]) {
        const r = evaluate({item});

        hp(r,100);

        assert.equal(
            r.outcomes[0].state.own.status,
            ""
        );

        assert.equal(
            r.outcomes[0].state.own.item,
            item
        );
    }
});

test("passive item has no effect at this order",() => {
    for (const item of [
        "choiceband",
        "choicespecs",
        "choicescarf",
        "focussash",
        "lifeorb",
        "bigroot",
        "gripclaw"
    ]) {
        hp(evaluate({item}),100);
    }
});

test("config HP synchronization",() => {
    const r = evaluate({
        item:"leftovers",
        config:{
            ability:"torrent",
            item:"leftovers",
            curHP:100
        }
    });

    const o = evaluated(r);

    assert.equal(
        o.state.own.config.curHP,109
    );
});

test("item is not consumed",() => {
    const r = evaluate({
        item:"leftovers"
    });

    const o = evaluated(r);

    assert.equal(
        o.state.own.item,"leftovers"
    );
});

test("invalid event order rejected",() => {
    assert.throws(
        () => createHeldItemResidualEvents(
            ["own","own"]
        ),
        /Invalid held item order/
    );
});

test("input immutability",() => {
    const input = {
        event:createHeldItemResidualEvents(
            ["own","enemy"]
        )[0],
        state:{
            own:pokemon({
                item:"leftovers"
            }),
            enemy:pokemon(),
            field:{weather:"none"}
        }
    };

    const before = structuredClone(input);

    resolveHeldItemResidualEvent(input);

    assert.deepEqual(input,before);
});

test("diagnostic authorization boundaries",() => {
    const r = evaluate({
        item:"leftovers"
    });

    evaluated(r);

    assert.equal(r.diagnosticOnly,true);
    assert.equal(r.executionAuthorized,false);
    assert.equal(r.formalEvidenceAuthorized,false);
    assert.equal(r.productionSelectionAuthorized,false);
    assert.equal(r.battleResultCalculated,false);
    assert.equal(r.residualCalculated,false);
});

assert.equal(passed,40);

console.log("\n=== EXISTING HELPER COMPARISON ===");

let comparisons = 0;

for (const maxHP of [
    10,100,120,131,135,
    142,154,155,170,714
]) {
    for (const currentHP of [
        1,
        Math.floor(maxHP/2),
        maxHP
    ]) {
        for (const item of [
            "leftovers",
            "blacksludge"
        ]) {
            for (const types of [
                ["Water"],
                ["Poison"],
                ["Water","Poison"]
            ]) {
                for (const ability of [
                    "torrent",
                    "magicguard"
                ]) {
                    const p = pokemon({
                        maxHP,
                        currentHP,
                        item,
                        types,
                        ability
                    });

                    const existing =
                        predictEndTurnV06(
                            p,{
                                weather:"none"
                            }
                        );

                    const r = evaluate(p);

                    evaluated(r);

                    assert.equal(
                        r.expectedOwnHP,
                        existing.outcomes[0]
                            .state.currentHP
                    );

                    comparisons++;
                }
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
    item:"leftovers",
    status:"brn"
},{},{
    weather:"sandstorm",
    includeStatus:true
});

for (let i = 0; i < 300; i++) {
    assert.deepEqual(
        evaluate({
            item:"leftovers",
            status:"brn"
        },{},{
            weather:"sandstorm",
            includeStatus:true
        }),
        baseline
    );
}

console.log("\n=== ITEM EVENT SUMMARY ===");
console.log("Core tests: 40/40 PASS");
console.log("Deterministic checks: 300/300 PASS");
console.log("ITEM EVENT ADAPTER: COMPLETE");
