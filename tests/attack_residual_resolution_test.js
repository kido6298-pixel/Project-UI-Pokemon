"use strict";

const assert = require("node:assert/strict");

const {
    resolveAttackResidual:resolve
} = require("../src/attack_residual_resolution");

let assertions=0;

function equal(actual,expected) {
    assert.deepEqual(actual,expected);
    assertions++;
}

function rejects(callback) {
    assert.throws(callback);
    assertions++;
}

function pokemon(currentHP,status="",ability="") {
    return {
        currentHP,
        maxHP:131,
        status,
        ability
    };
}

const own = pokemon(127,"brn");
const enemy = pokemon(0);

console.log("=== BATTLE TERMINATION TESTS ===");

const finalKO = resolve({
    own,
    enemy,
    ownBench:0,
    enemyBench:0
});

equal(finalKO.ownHP,127);
equal(finalKO.enemyHP,0);
equal(finalKO.classification,"win");
equal(finalKO.events.length,0);

const benchKO = resolve({
    own,
    enemy,
    ownBench:0,
    enemyBench:1
});

equal(benchKO.ownHP,111);
equal(benchKO.enemyHP,0);
equal(benchKO.classification,"ongoing");
equal(benchKO.events[0].damage,16);

const unknown = resolve({
    own,
    enemy
});

equal(unknown.classification,"unknown");
equal(unknown.ownHP,127);
equal(unknown.events.length,0);

const loss = resolve({
    own:pokemon(0),
    enemy:pokemon(127,"brn"),
    ownBench:0,
    enemyBench:0
});

equal(loss.classification,"loss");
equal(loss.enemyHP,127);
equal(loss.events.length,0);

const draw = resolve({
    own:pokemon(0),
    enemy:pokemon(0),
    ownBench:0,
    enemyBench:0
});

equal(draw.classification,"draw");
equal(draw.events.length,0);

console.log("Battle termination: PASS");

console.log("=== BURN AND ABILITY TESTS ===");

for (const [ability,expectedHP] of [
    ["",111],
    ["Heatproof",119],
    ["Magic Guard",127]
]) {
    const result = resolve({
        own:pokemon(127,"brn",ability),
        enemy:pokemon(100),
        ownBench:0,
        enemyBench:0
    });

    equal(result.ownHP,expectedHP);
    equal(result.enemyHP,100);
    equal(result.classification,"ongoing");
}

const residualKO = resolve({
    own:pokemon(1,"brn"),
    enemy:pokemon(100),
    ownBench:0,
    enemyBench:0
});

equal(residualKO.ownHP,0);
equal(residualKO.classification,"loss");

const residualBenchKO = resolve({
    own:pokemon(1,"brn"),
    enemy:pokemon(100),
    ownBench:1,
    enemyBench:0
});

equal(residualBenchKO.ownHP,0);
equal(residualBenchKO.classification,"ongoing");

console.log("Burn and abilities: PASS");

console.log("=== RESIDUAL ORDER TESTS ===");

const both = {
    own:pokemon(1,"brn"),
    enemy:pokemon(1,"brn"),
    ownBench:0,
    enemyBench:0
};

const ownFirst = resolve({
    ...both,
    residualOrder:["own","enemy"]
});

equal(ownFirst.classification,"loss");
equal(ownFirst.ownHP,0);
equal(ownFirst.enemyHP,1);
equal(ownFirst.events.length,1);

const enemyFirst = resolve({
    ...both,
    residualOrder:["enemy","own"]
});

equal(enemyFirst.classification,"win");
equal(enemyFirst.ownHP,1);
equal(enemyFirst.enemyHP,0);
equal(enemyFirst.events.length,1);

const orderUnknown = resolve(both);

equal(orderUnknown.classification,"unknown");
equal(orderUnknown.events.length,0);

const bothBench = resolve({
    ...both,
    ownBench:1,
    enemyBench:1,
    residualOrder:["own","enemy"]
});

equal(bothBench.classification,"ongoing");
equal(bothBench.ownHP,0);
equal(bothBench.enemyHP,0);
equal(bothBench.events.length,2);

console.log("Residual order: PASS");

console.log("=== INVALID INPUT TESTS ===");

for (const count of [-1,3,1.5,NaN,"1"]) {
    rejects(()=>resolve({
        own,
        enemy,
        ownBench:count
    }));
}

for (const hp of [-1,132,NaN,1.5]) {
    rejects(()=>resolve({
        own:pokemon(hp),
        enemy
    }));
}

for (const order of [
    [],
    ["own"],
    ["own","own"],
    ["enemy","other"],
    "own"
]) {
    rejects(()=>resolve({
        own,
        enemy,
        residualOrder:order
    }));
}

console.log("Invalid inputs: PASS");

console.log("=== INTEGRITY AND REPRODUCIBILITY ===");

const input = {
    own,
    enemy,
    ownBench:0,
    enemyBench:1
};

const original = structuredClone(input);
const expected = resolve(input);

equal(expected.diagnosticOnly,true);
equal(expected.executionAuthorized,false);
equal(expected.formalEvidenceAuthorized,false);

const start = process.hrtime.bigint();

for (let i=0;i<10000;i++) {
    equal(resolve(input),expected);
}

equal(input,original);

const elapsed =
    Number(process.hrtime.bigint()-start)/1e6;

console.log("Deterministic evaluations: 10000/10000");
console.log("Elapsed ms:",elapsed.toFixed(3));
console.log("Mean ms:",(elapsed/10000).toFixed(6));
console.log("Assertions:",assertions);
console.log("ATTACK RESIDUAL RESOLUTION: PASS");
