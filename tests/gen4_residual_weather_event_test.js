"use strict";

const assert = require("node:assert/strict");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

const {
    createStatusResidualEvents,
    resolveStatusResidualEvent
} = require("../src/gen4_residual_status_event");

const {
    createWeatherResidualEvent,
    resolveWeatherResidualEvent
} = require("../src/gen4_residual_weather_event");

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
    weather,
    own = {},
    enemy = {},
    options = {}
) {
    const schedule = [
        createWeatherResidualEvent()
    ];

    if (options.includeStatus) {
        schedule.push(
            ...createStatusResidualEvents(
                options.order ?? ["own","enemy"]
            )
        );
    }

    return evaluateResidualSchedule({
        own:pokemon(own),
        enemy:pokemon(enemy),
        ownBench:options.ownBench ?? 0,
        enemyBench:options.enemyBench ?? 0,
        field:{
            weather,
            ...options.field
        },
        schedule
    },args =>
        args.event.id === "weather_residual"
            ? resolveWeatherResidualEvent(args)
            : resolveStatusResidualEvent(args)
    );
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

test("no weather",() => {
    hp(evaluate("none"),100);
});

test("sandstorm damages both",() => {
    hp(evaluate("sandstorm"),91,91);
});

test("rock type immunity",() => {
    hp(evaluate("sandstorm",{
        species:"Golem",
        ability:"rockhead"
    }),100,91);
});

test("ground type immunity",() => {
    hp(evaluate("sandstorm",{
        species:"Donphan",
        ability:"sturdy"
    }),100,91);
});

test("steel type immunity",() => {
    hp(evaluate("sandstorm",{
        species:"Metagross",
        ability:"clearbody"
    }),100,91);
});

test("sand veil immunity",() => {
    hp(evaluate("sandstorm",{
        species:"Cacturne",
        ability:"sandveil"
    }),100,91);
});

test("hail damages both",() => {
    hp(evaluate("hail"),91,91);
});

test("ice type immunity",() => {
    hp(evaluate("hail",{
        species:"Glalie",
        ability:"innerfocus"
    }),100,91);
});

test("snow cloak immunity",() => {
    hp(evaluate("hail",{
        species:"Froslass",
        ability:"snowcloak",
        types:["Ghost"]
    }),100,91);
});

test("ice body recovery",() => {
    hp(evaluate("hail",{
        species:"Glalie",
        ability:"icebody"
    }),109,91);
});

test("rain dish recovery",() => {
    hp(evaluate("raindance",{
        species:"Ludicolo",
        ability:"raindish"
    }),109);
});

test("dry skin rain recovery",() => {
    hp(evaluate("rain",{
        species:"Toxicroak",
        ability:"dryskin"
    }),119);
});

test("dry skin sunlight damage",() => {
    hp(evaluate("sunnyday",{
        species:"Toxicroak",
        ability:"dryskin"
    }),81);
});

test("solar power sunlight damage",() => {
    hp(evaluate("sun",{
        species:"Sunflora",
        ability:"solarpower"
    }),81);
});

test("magic guard sandstorm immunity",() => {
    hp(evaluate("sandstorm",{
        species:"Clefable",
        ability:"magicguard"
    }),100,91);
});

test("magic guard hail immunity",() => {
    hp(evaluate("hail",{
        species:"Clefable",
        ability:"magicguard"
    }),100,91);
});

test("cloud nine suppresses both sides",() => {
    hp(evaluate("sandstorm",{
        species:"Golduck",
        ability:"cloudnine"
    }),100);
});

test("air lock suppresses both sides",() => {
    hp(evaluate("hail",{},{
        species:"Rayquaza",
        ability:"airlock"
    }),100);
});

test("fainted cloud nine does not suppress",() => {
    hp(evaluate("sandstorm",{
        species:"Golduck",
        ability:"cloudnine",
        currentHP:0
    },{},{
        ownBench:1
    }),0,91);
});

test("explicit weather suppression",() => {
    hp(evaluate("hail",{},{},{
        field:{weatherSuppressed:true}
    }),100);
});

test("hydration clears status before burn",() => {
    const r = evaluate("rain",{
        species:"Dewgong",
        ability:"hydration",
        status:"brn"
    },{},{
        includeStatus:true
    });

    const o = evaluated(r);

    assert.equal(r.expectedOwnHP,100);
    assert.equal(o.state.own.status,"");
    assert.equal(o.state.own.toxicCounter,0);
});

test("hydration clears toxic counter",() => {
    const r = evaluate("rain",{
        species:"Dewgong",
        ability:"hydration",
        status:"tox",
        toxicCounter:5
    });

    const o = evaluated(r);

    assert.equal(o.state.own.status,"");
    assert.equal(o.state.own.toxicCounter,0);
});

test("weather does not apply held item",() => {
    hp(evaluate("sandstorm",{
        item:"leftovers"
    }),91,91);
});

test("weather does not apply status damage",() => {
    hp(evaluate("sandstorm",{
        status:"brn"
    }),91,91);
});

test("weather followed by status",() => {
    hp(evaluate("sandstorm",{
        status:"brn"
    },{},{
        includeStatus:true
    }),72,91);
});

test("weather does not activate orb",() => {
    const r = evaluate("rain",{
        item:"toxicorb"
    });

    const o = evaluated(r);

    assert.equal(o.state.own.status,"");
    assert.equal(o.state.own.item,"toxicorb");
});

test("atomic double final faint",() => {
    const r = evaluate("sandstorm",{
        currentHP:5
    },{
        currentHP:5
    });

    hp(r,0,0);
    assert.equal(r.drawChance,1);
});

test("atomic double faint with reserves",() => {
    const r = evaluate("hail",{
        currentHP:5
    },{
        currentHP:5
    },{
        ownBench:1,
        enemyBench:1
    });

    const o = evaluated(r);

    assert.equal(r.ongoingChance,1);

    assert.deepEqual(
        o.replacementRequired,
        {own:true,enemy:true}
    );
});

test("atomic double faint own reserve only",() => {
    const r = evaluate("sandstorm",{
        currentHP:5
    },{
        currentHP:5
    },{
        ownBench:1
    });

    hp(r,0,0);
    assert.equal(r.winChance,1);
});

test("terminal weather prevents later burn",() => {
    const r = evaluate("sandstorm",{
        currentHP:5
    },{
        status:"brn"
    },{
        includeStatus:true
    });

    const o = evaluated(r);

    assert.equal(r.lossChance,1);
    assert.equal(r.expectedEnemyHP,91);
    assert.equal(o.events.length,1);
});

test("weather recovery capped at max HP",() => {
    hp(evaluate("rain",{
        species:"Ludicolo",
        ability:"raindish",
        currentHP:150
    }),154);
});

test("unknown weather holds",() => {
    assert.equal(
        evaluate("unknown").status,
        "held"
    );
});

test("unknown ability holds",() => {
    assert.equal(
        evaluate("hail",{ability:""}).status,
        "held"
    );
});

test("confirmed ability suppression permits weather damage",() => {
    const result = evaluate("hail",{
        abilitySuppressed:true
    });

    assert.equal(result.status,"evaluated");
    assert.equal(result.outcomes.length,1);

    const outcome = result.outcomes[0];

    assert.equal(outcome.probability,1);
    assert.equal(outcome.state.own.currentHP,91);
    assert.equal(outcome.state.enemy.currentHP,91);
    assert.equal(outcome.state.own.abilitySuppressed,true);
    assert.equal(outcome.state.own.ability,"torrent");
});

test("weather expiration holds",() => {
    assert.equal(
        evaluate("hail",{},{},{
            field:{weatherTurnsRemaining:1}
        }).status,
        "held"
    );
});

test("unknown suppression holds",() => {
    assert.equal(
        evaluate("hail",{},{},{
            field:{weatherSuppressed:"unknown"}
        }).status,
        "held"
    );
});

test("special berry interaction holds",() => {
    assert.equal(
        evaluate("hail",{
            item:"custapberry"
        }).status,
        "held"
    );
});

test("heal block interaction holds",() => {
    assert.equal(
        evaluate("rain",{
            ability:"raindish",
            healBlock:true
        }).status,
        "held"
    );
});

test("invalid effective types hold",() => {
    assert.equal(
        evaluate("hail",{
            types:["Fairy"]
        }).status,
        "held"
    );
});

test("config HP synchronization",() => {
    const r = evaluate("sandstorm",{
        config:{
            ability:"torrent",
            curHP:100
        }
    });

    const o = evaluated(r);

    assert.equal(o.state.own.config.curHP,91);
});

test("input immutability",() => {
    const input = {
        event:createWeatherResidualEvent(),
        state:{
            own:pokemon(),
            enemy:pokemon(),
            field:{weather:"hail"}
        }
    };

    const before = structuredClone(input);

    resolveWeatherResidualEvent(input);

    assert.deepEqual(input,before);
});

test("diagnostic authorization boundaries",() => {
    const r = evaluate("hail");

    evaluated(r);

    assert.equal(r.diagnosticOnly,true);
    assert.equal(r.executionAuthorized,false);
    assert.equal(r.formalEvidenceAuthorized,false);
    assert.equal(r.productionSelectionAuthorized,false);
    assert.equal(r.battleResultCalculated,false);
    assert.equal(r.residualCalculated,false);
});

assert.equal(passed,42);

const baseline = evaluate("sandstorm",{
    status:"brn"
},{},{
    includeStatus:true
});

for (let i = 0; i < 300; i++) {
    assert.deepEqual(
        evaluate("sandstorm",{
            status:"brn"
        },{},{
            includeStatus:true
        }),
        baseline
    );
}

console.log("\n=== WEATHER EVENT SUMMARY ===");
console.log("Core tests: 42/42 PASS");
console.log("Deterministic checks: 300/300 PASS");
console.log("WEATHER EVENT ADAPTER: COMPLETE");
