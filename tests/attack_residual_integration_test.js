"use strict";

const assert = require("node:assert/strict");

const {
    evaluateAttackTurn:legacy
} = require("../src/attack_turn");

const {
    evaluateAttackTurn:fast
} = require("../src/attack_turn_fast");

const {
    createRandom
} = require("../src/random");

let assertions=0;

function equal(actual,expected) {
    assert.deepEqual(actual,expected);
    assertions++;
}

function rejects(callback) {
    assert.throws(callback);
    assertions++;
}

const fixture = {
    own:{
        species:"Garchomp",
        currentHP:127,
        maxHP:131,
        status:"brn"
    },
    enemy:{
        species:"Suicune",
        currentHP:138,
        maxHP:222
    },
    ownRolls:[150],
    enemyRolls:[100],
    firstChance:1
};

console.log("=== ORIGINAL FAILURE REGRESSION ===");

const compatibility = fast(fixture);

equal(compatibility,legacy(fixture));
equal(compatibility.expectedOwnHP,111);
equal(compatibility.expectedEnemyHP,0);

console.log("Compatibility mode: PASS");

console.log("=== EXPLICIT PARTY CONTEXT ===");

const finalKO = {
    ...fixture,
    residualContext:{
        ownBench:0,
        enemyBench:0
    }
};

equal(fast(finalKO),legacy(finalKO));
equal(fast(finalKO).expectedOwnHP,127);
equal(fast(finalKO).expectedEnemyHP,0);

const benchKO = {
    ...fixture,
    residualContext:{
        ownBench:0,
        enemyBench:1
    }
};

equal(fast(benchKO),legacy(benchKO));
equal(fast(benchKO).expectedOwnHP,111);

for (const evaluate of [legacy,fast]) {
    rejects(()=>evaluate({
        ...fixture,
        residualContext:{}
    }));

    rejects(()=>evaluate({
        ...fixture,
        residualContext:{
            ownBench:0,
            enemyBench:3
        }
    }));
}

console.log("Party context: PASS");

console.log("=== DOUBLE BURN ORDER ===");

const doubleBurn = {
    own:{
        species:"Garchomp",
        currentHP:1,
        maxHP:131,
        status:"brn"
    },
    enemy:{
        species:"Suicune",
        currentHP:1,
        maxHP:222,
        status:"brn"
    },
    ownRolls:[0],
    enemyRolls:[0],
    firstChance:1
};

for (const order of [
    ["own","enemy"],
    ["enemy","own"]
]) {
    const input = {
        ...doubleBurn,
        residualContext:{
            ownBench:0,
            enemyBench:0,
            residualOrder:order
        }
    };

    const result = fast(input);

    equal(result,legacy(input));

    equal(
        result.ownKOChance,
        order[0]==="own"?1:0
    );

    equal(
        result.enemyKOChance,
        order[0]==="enemy"?1:0
    );
}

for (const evaluate of [legacy,fast]) {
    rejects(()=>evaluate({
        ...doubleBurn,
        residualContext:{
            ownBench:0,
            enemyBench:0
        }
    }));
}

console.log("Double burn order: PASS");

console.log("=== RANDOMIZED CONTEXT COMPARISON ===");

const random = createRandom(20261129);

function integer(min,max) {
    return min+Math.floor(
        random()*(max-min+1)
    );
}

function pokemon(species) {
    const maxHP=integer(1,362);

    return {
        species,
        maxHP,
        currentHP:integer(1,maxHP),

        status:[
            undefined,"brn","par","psn",
            "tox","slp","frz"
        ][integer(0,6)],

        ability:[
            "","Heatproof","Magic Guard"
        ][integer(0,2)]
    };
}

function rolls() {
    return Array.from(
        {length:integer(1,16)},
        ()=>integer(0,400)
    );
}

let outcomeChecks=0;

const started=performance.now();

for (let i=0;i<10000;i++) {
    const input = {
        own:pokemon("Garchomp"),
        enemy:pokemon("Suicune"),
        ownRolls:rolls(),
        enemyRolls:rolls(),

        ownAccuracy:
            [0,0.5,0.8,0.9,1][integer(0,4)],

        enemyAccuracy:
            [0,0.5,0.8,0.9,1][integer(0,4)],

        firstChance:
            [0,0.25,0.5,0.75,1][integer(0,4)],

        residualContext:{
            ownBench:integer(0,2),
            enemyBench:integer(0,2),

            residualOrder:integer(0,1)
                ? ["own","enemy"]
                : ["enemy","own"]
        }
    };

    const snapshot=structuredClone(input);

    const expected=legacy(input);
    const actual=fast(input);

    equal(actual,expected);
    equal(input,snapshot);

    assert.ok(
        Math.abs(actual.probabilitySum-1)<1e-9
    );

    assertions++;
    outcomeChecks+=actual.outcomes.length;
}

console.log("Context comparisons: 10000/10000");
console.log("Outcome checks:",outcomeChecks);
console.log(
    "Elapsed ms:",
    (performance.now()-started).toFixed(3)
);

console.log("Assertions:",assertions);
console.log("RESIDUAL INTEGRATION: PASS");
