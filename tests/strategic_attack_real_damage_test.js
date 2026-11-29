"use strict";

const assert = require("node:assert/strict");

const {
    Pokemon,
    Generations
} = require("@smogon/calc");

const {
    predictAttackTurn
} = require("../src/attack_prediction_fast");

const {
    evaluateSimpleAttack,
    evaluateAttackScenarios
} = require("../src/strategic_attack_score");

const gen = Generations.get(4);

let assertions=0;

function check(condition,message) {
    assert.ok(condition,message);
    assertions++;
}

function near(actual,expected,label) {
    check(
        Number.isFinite(actual) &&
        Number.isFinite(expected) &&
        Math.abs(actual-expected)<1e-8,
        `${label}: ${actual} != ${expected}`
    );
}

function equal(actual,expected) {
    assert.deepEqual(actual,expected);
    assertions++;
}

function makePokemon(species,options={}) {
    const config = {
        species,
        level:50,
        nature:"Hardy",

        ivs:{
            hp:31,atk:31,def:31,
            spa:31,spd:31,spe:31
        },

        evs:{
            hp:0,atk:0,def:0,
            spa:0,spd:0,spe:0
        },

        ...options
    };

    const pokemon = new Pokemon(
        gen,
        species,
        config
    );

    return {
        ...config,
        curHP:options.curHP ?? pokemon.maxHP()
    };
}

const garchomp = makePokemon("Garchomp",{
    nature:"Jolly",
    ability:"Sand Veil",
    evs:{hp:4,atk:252,spe:252}
});

const heatran = makePokemon("Heatran",{
    nature:"Modest",
    ability:"Flash Fire",
    evs:{hp:4,spa:252,spe:252}
});

const gengar = makePokemon("Gengar",{
    nature:"Timid",
    ability:"Levitate",
    evs:{hp:4,spa:252,spe:252}
});

const tyranitar = makePokemon("Tyranitar",{
    nature:"Adamant",
    ability:"Sand Stream",
    evs:{hp:252,atk:252,spd:4}
});

const scizor = makePokemon("Scizor",{
    nature:"Adamant",
    ability:"Technician",
    evs:{hp:252,atk:252,spd:4}
});

function battle(
    own,
    enemy,
    ownMove,
    enemyMove,
    extra={}
) {
    return {
        own,
        enemy,
        ownMove,
        enemyMove,
        attackField:{},
        defenseField:{},
        ...extra
    };
}

const cases = [
    [
        "superEffective",
        battle(
            garchomp,heatran,
            "Earthquake","Flamethrower"
        )
    ],
    [
        "levitateImmunity",
        battle(
            garchomp,gengar,
            "Earthquake","Shadow Ball"
        )
    ],
    [
        "normalAttack",
        battle(
            garchomp,tyranitar,
            "Earthquake","Crunch"
        )
    ],
    [
        "inaccurateAttack",
        battle(
            garchomp,tyranitar,
            "Stone Edge","Crunch"
        )
    ],
    [
        "priorityAttack",
        battle(
            scizor,gengar,
            "Bullet Punch","Shadow Ball"
        )
    ],
    [
        "speedTie",
        battle(
            garchomp,garchomp,
            "Dragon Claw","Dragon Claw"
        )
    ],
    [
        "trickRoom",
        battle(
            garchomp,tyranitar,
            "Earthquake","Crunch",
            {trickRoom:true}
        )
    ],
    [
        "guaranteedKO",
        battle(
            garchomp,
            {...heatran,curHP:1},
            "Earthquake","Flamethrower"
        )
    ],
    [
        "burnedAttack",
        battle(
            {...garchomp,status:"brn"},
            tyranitar,
            "Earthquake","Crunch"
        )
    ],
    [
        "burnedGuaranteedKO",
        battle(
            {...garchomp,status:"brn"},
            {...heatran,curHP:1},
            "Earthquake","Flamethrower"
        )
    ],
    [
        "enemyBurned",
        battle(
            garchomp,
            {...tyranitar,status:"brn"},
            "Earthquake","Crunch"
        )
    ],
    [
        "bothBurned",
        battle(
            {...garchomp,status:"brn"},
            {...tyranitar,status:"brn"},
            "Earthquake","Crunch"
        )
    ]
];

console.log("=== REAL DAMAGE INTEGRATION ===");

const results = new Map();

for (const [name,options] of cases) {
    const original = structuredClone(options);

    const raw = predictAttackTurn(options);
    const scored = evaluateSimpleAttack(options);

    equal(options,original);

    check(
        Number.isFinite(scored.score),
        name+" invalid score"
    );

    near(
        scored.expectedOwnHP,
        raw.expectedOwnHP/raw.probabilitySum,
        name+" own HP"
    );

    near(
        scored.expectedEnemyHP,
        raw.expectedEnemyHP/raw.probabilitySum,
        name+" enemy HP"
    );

    near(
        scored.ownKOChance,
        raw.ownKOChance/raw.probabilitySum,
        name+" own KO"
    );

    near(
        scored.enemyKOChance,
        raw.enemyKOChance/raw.probabilitySum,
        name+" enemy KO"
    );

    near(
        scored.firstChance,
        raw.order.firstChance,
        name+" action order"
    );

    near(
        scored.components.damage,
        scored.expectedEnemyHPLoss /
            raw.outgoing.maxHP,
        name+" damage component"
    );

    near(
        scored.components.survival,
        -scored.expectedOwnHPLoss /
            raw.incoming.maxHP,
        name+" survival component"
    );

    near(
        scored.components.knockout,
        scored.enemyKOChance-scored.ownKOChance,
        name+" knockout component"
    );

    near(
        scored.probabilitySum,
        1,
        name+" probability sum"
    );

    check(
        scored.ownKOChance>=0 &&
        scored.ownKOChance<=1,
        name+" own KO bounds"
    );

    check(
        scored.enemyKOChance>=0 &&
        scored.enemyKOChance<=1,
        name+" enemy KO bounds"
    );

    equal(scored.diagnosticOnly,true);
    equal(scored.executionAuthorized,false);
    equal(scored.formalEvidenceAuthorized,false);

    results.set(name,{raw,scored});

    console.log(JSON.stringify({
        name,
        ownMove:scored.ownMove,
        enemyMove:scored.enemyMove,
        outgoingRolls:raw.outgoing.rolls,
        incomingRolls:raw.incoming.rolls,
        enemyHPLoss:scored.expectedEnemyHPLoss,
        ownHPLoss:scored.expectedOwnHPLoss,
        enemyKOChance:scored.enemyKOChance,
        ownKOChance:scored.ownKOChance,
        firstChance:scored.firstChance,
        score:scored.score,
        probabilityCorrections:
            scored.probabilityCorrections
    }));
}

console.log(
    "Real damage cases:",
    cases.length+"/"+cases.length+" PASS"
);

console.log("=== GEN4 MECHANICS CHECK ===");

function get(name) {
    return results.get(name).scored;
}

function raw(name) {
    return results.get(name).raw;
}

check(
    raw("superEffective").outgoing.rolls
        .every(damage=>damage>0),
    "Super effective damage"
);

check(
    raw("levitateImmunity").outgoing.rolls
        .every(damage=>damage===0),
    "Levitate immunity"
);

near(
    get("levitateImmunity").expectedEnemyHPLoss,
    0,
    "Immune enemy HP loss"
);

near(
    get("priorityAttack").firstChance,
    1,
    "Bullet Punch priority"
);

near(
    get("speedTie").firstChance,
    0.5,
    "Speed tie"
);

near(
    get("normalAttack").firstChance,
    1,
    "Normal speed order"
);

near(
    get("trickRoom").firstChance,
    0,
    "Trick Room order"
);

equal(
    get("guaranteedKO").enemyKOChance,
    1
);

near(
    get("guaranteedKO").expectedEnemyHPLoss,
    1,
    "Guaranteed KO HP loss"
);

near(
    get("guaranteedKO").expectedOwnHPLoss,
    0,
    "Counterattack prevented"
);

check(
    Math.max(...raw("burnedAttack").outgoing.rolls) <
    Math.max(...raw("normalAttack").outgoing.rolls),
    "Burn physical damage reduction"
);

console.log("Gen4 mechanics: PASS");

console.log("=== BURN RESIDUAL REGRESSION ===");

const burnedKO = get("burnedGuaranteedKO");
const burnedRaw = raw("burnedGuaranteedKO");

equal(burnedKO.enemyKOChance,1);

near(
    burnedKO.expectedOwnHPLoss,
    Math.max(
        1,
        Math.floor(burnedRaw.incoming.maxHP/8)
    ),
    "Compatibility burn residual after KO"
);

check(
    get("enemyBurned").expectedEnemyHPLoss >=
    get("normalAttack").expectedEnemyHPLoss,
    "Enemy burn residual"
);

check(
    Math.max(...raw("bothBurned").incoming.rolls) <
    Math.max(...raw("burnedAttack").incoming.rolls),
    "Enemy burn physical reduction"
);

console.log("Burn residual regression: PASS");

console.log("=== REAL SCENARIO WEIGHTING ===");

const weighted = evaluateAttackScenarios({
    own:garchomp,
    ownMove:"Earthquake",

    scenarios:[
        {
            probability:0.6,
            enemy:heatran,
            enemyMove:"Flamethrower"
        },
        {
            probability:0.4,
            enemy:gengar,
            enemyMove:"Shadow Ball"
        }
    ]
});

near(
    weighted.score,
    get("superEffective").score*0.6+
    get("levitateImmunity").score*0.4,
    "Weighted score"
);

near(
    weighted.enemyKOChance,
    get("superEffective").enemyKOChance*0.6+
    get("levitateImmunity").enemyKOChance*0.4,
    "Weighted KO chance"
);

near(
    weighted.expectedEnemyHPLoss,
    get("superEffective").expectedEnemyHPLoss*0.6+
    get("levitateImmunity").expectedEnemyHPLoss*0.4,
    "Weighted enemy HP loss"
);

equal(weighted.scenarioCount,2);
equal(weighted.executionAuthorized,false);
equal(weighted.formalEvidenceAuthorized,false);

console.log("Real scenario weighting: PASS");

console.log("=== REAL DAMAGE REPRODUCIBILITY ===");

const repetitions=100;
const timings=[];

const start=process.hrtime.bigint();

for (let i=0;i<repetitions;i++) {
    for (const [name,options] of cases) {
        const begin=process.hrtime.bigint();

        const result=evaluateSimpleAttack(options);

        timings.push(
            Number(process.hrtime.bigint()-begin)/1e6
        );

        equal(result,get(name));
    }
}

const elapsed=
    Number(process.hrtime.bigint()-start)/1e6;

timings.sort((a,b)=>a-b);

function percentile(p) {
    return timings[
        Math.max(
            0,
            Math.ceil(timings.length*p)-1
        )
    ];
}

const mean=
    timings.reduce((a,b)=>a+b,0)/
    timings.length;

console.log(
    "Deterministic evaluations:",
    repetitions*cases.length
);

console.log("Elapsed ms:",elapsed.toFixed(3));
console.log("Mean evaluation ms:",mean.toFixed(6));
console.log("P50 ms:",percentile(0.5).toFixed(6));
console.log("P95 ms:",percentile(0.95).toFixed(6));
console.log("P99 ms:",percentile(0.99).toFixed(6));
console.log("Max ms:",timings.at(-1).toFixed(6));

console.log("Assertions:",assertions);
console.log("REAL DAMAGE INTEGRATION: PASS");
