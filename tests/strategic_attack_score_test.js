"use strict";

const assert = require("node:assert/strict");

const {
    scoreAttackPrediction,
    evaluateSimpleAttack,
    evaluateAttackScenarios
} = require("../src/strategic_attack_score");

let assertions = 0;

function equal(actual, expected) {
    assert.deepEqual(actual, expected);
    assertions++;
}

function near(actual, expected) {
    assert.ok(
        Math.abs(actual - expected) < 1e-9,
        `${actual} != ${expected}`
    );

    assertions++;
}

function rejects(callback) {
    assert.throws(callback);
    assertions++;
}

function fixture(outcomes) {
    return {
        incoming:{
            currentHP:100,
            maxHP:100
        },
        outgoing:{
            currentHP:100,
            maxHP:100
        },
        outcomes
    };
}

console.log("=== SYNTHETIC OUTCOME TESTS ===");

const win = scoreAttackPrediction(fixture([
    {ownHP:100,enemyHP:0,probability:1}
]));

near(win.score,2);
equal(win.enemyKOChance,1);
equal(win.ownKOChance,0);
near(win.expectedEnemyHPLoss,100);

const loss = scoreAttackPrediction(fixture([
    {ownHP:0,enemyHP:100,probability:1}
]));

near(loss.score,-2);
equal(loss.ownKOChance,1);
equal(loss.enemyKOChance,0);

const neutral = scoreAttackPrediction(fixture([
    {ownHP:100,enemyHP:100,probability:1}
]));

near(neutral.score,0);

const mixed = scoreAttackPrediction(fixture([
    {ownHP:100,enemyHP:0,probability:0.25},
    {ownHP:0,enemyHP:100,probability:0.25},
    {ownHP:80,enemyHP:50,probability:0.5}
]));

near(mixed.expectedOwnHP,65);
near(mixed.expectedEnemyHP,50);
near(mixed.ownKOChance,0.25);
near(mixed.enemyKOChance,0.25);
near(mixed.score,0.15);

equal(mixed.diagnosticOnly,true);
equal(mixed.executionAuthorized,false);
equal(mixed.formalEvidenceAuthorized,false);

console.log("Synthetic outcomes: PASS");

console.log("=== ROUNDING ERROR TESTS ===");

const rounded = scoreAttackPrediction(fixture([
    {
        ownHP:100,
        enemyHP:0,
        probability:1.0000000000000002
    }
]));

equal(rounded.enemyKOChance,1);
equal(rounded.expectedOwnHP,100);
equal(rounded.expectedOwnHPLoss,0);
equal(rounded.probabilityCorrections,1);
equal(rounded.probabilitySum,1);
near(rounded.score,2);

const negativeRounding = scoreAttackPrediction(fixture([
    {
        ownHP:100,
        enemyHP:0,
        probability:1.0000000000000002
    },
    {
        ownHP:0,
        enemyHP:100,
        probability:-Number.EPSILON
    }
]));

equal(negativeRounding.enemyKOChance,1);
equal(negativeRounding.ownKOChance,0);
equal(negativeRounding.probabilityCorrections,2);

console.log("Floating point correction: PASS");

console.log("=== INVALID INPUT TESTS ===");

for (const probability of [
    -1,
    -0.00000001,
    1.00000001,
    2,
    NaN,
    Infinity,
    0.5
]) {
    rejects(() => scoreAttackPrediction(fixture([
        {ownHP:100,enemyHP:0,probability}
    ])));
}

for (const ownHP of [-1,101,1.5,NaN]) {
    rejects(() => scoreAttackPrediction(fixture([
        {ownHP,enemyHP:0,probability:1}
    ])));
}

rejects(() => scoreAttackPrediction(fixture([])));

rejects(() => evaluateSimpleAttack({
    ownMove:"Hypnosis",
    enemyMove:"Earthquake"
}));

rejects(() => evaluateAttackScenarios({
    ownMove:"Earthquake",
    scenarios:[]
}));

rejects(() => evaluateAttackScenarios({
    ownMove:"Earthquake",
    scenarios:[{probability:0.5}]
}));

console.log("Invalid inputs: PASS");

console.log("=== PREDICTION INTEGRATION ===");

function pokemon(species,hp,speed) {
    return {
        species,
        level:50,
        nature:"Hardy",
        currentHP:hp,
        maxHP:hp,
        speed
    };
}

const own = pokemon("Garchomp",180,150);
const enemy = pokemon("Tyranitar",180,100);

const calculations = {
    effectiveSpeed(p) {
        return p.speed;
    },

    predictDamage({defender,move}) {
        return {
            currentHP:defender.currentHP,
            maxHP:defender.maxHP,

            rolls:move === "Earthquake"
                ? [100,110,120]
                : [40,50,60]
        };
    }
};

const options = {
    own,
    enemy,
    ownMove:"Earthquake",
    enemyMove:"Crunch",
    calculations
};

const cases = [
    ["normal",{},110,50,0,0,1],

    ["trickRoom",{
        trickRoom:true
    },110,50,0,0,0],

    ["priority",{
        enemyMove:"Quick Attack"
    },110,50,0,0,0],

    ["speedTie",{
        enemy:{...enemy,speed:150}
    },110,50,0,0,0.5],

    ["accuracy",{
        ownMove:"Stone Edge"
    },40,50,0,0,1],

    ["enemyKO",{
        enemy:{...enemy,currentHP:90}
    },90,0,0,1,1],

    ["ownKO",{
        own:{...own,currentHP:30}
    },110,30,1,0,1],

    ["bothLowHP",{
        own:{...own,currentHP:30},
        enemy:{...enemy,currentHP:90}
    },90,0,0,1,1]
];

for (const [
    name,
    changes,
    enemyLoss,
    ownLoss,
    ownKO,
    enemyKO,
    firstChance
] of cases) {
    const result = evaluateSimpleAttack({
        ...options,
        ...changes
    });

    near(result.expectedEnemyHPLoss,enemyLoss);
    near(result.expectedOwnHPLoss,ownLoss);
    near(result.ownKOChance,ownKO);
    near(result.enemyKOChance,enemyKO);
    near(result.firstChance,firstChance);

    assert.ok(result.ownKOChance >= 0);
    assert.ok(result.ownKOChance <= 1);
    assert.ok(result.enemyKOChance >= 0);
    assert.ok(result.enemyKOChance <= 1);

    assertions += 4;

    for (const outcome of result.outcomes) {
        assert.ok(outcome.probability >= 0);
        assert.ok(outcome.probability <= 1);
        assertions += 2;
    }

    console.log(
        name + ": PASS",
        "corrections=" + result.probabilityCorrections
    );
}

console.log("Prediction cases: 8/8 PASS");

console.log("=== SCENARIO WEIGHTING ===");

const scenarios = evaluateAttackScenarios({
    own,
    ownMove:"Earthquake",

    scenarios:[
        {
            probability:0.75,
            enemy,
            enemyMove:"Crunch",
            calculations
        },
        {
            probability:0.25,
            enemy:{...enemy,currentHP:90},
            enemyMove:"Crunch",
            calculations
        }
    ]
});

near(scenarios.enemyKOChance,0.25);
near(scenarios.expectedOwnHPLoss,37.5);
near(scenarios.expectedEnemyHPLoss,105);
equal(scenarios.scenarioCount,2);

equal(scenarios.executionAuthorized,false);
equal(scenarios.formalEvidenceAuthorized,false);

console.log("Scenario weighting: PASS");

console.log("=== REPRODUCIBILITY ===");

const normal = evaluateSimpleAttack(options);

const knockoutOptions = {
    ...options,
    enemy:{...enemy,currentHP:90}
};

const knockout = evaluateSimpleAttack(
    knockoutOptions
);

const start = process.hrtime.bigint();

for (let i=0;i<1000;i++) {
    equal(
        evaluateSimpleAttack(options),
        normal
    );

    equal(
        evaluateSimpleAttack(knockoutOptions),
        knockout
    );
}

const elapsed =
    Number(process.hrtime.bigint()-start)/1e6;

console.log("Deterministic evaluations: 2000/2000");
console.log("Elapsed ms:",elapsed.toFixed(3));
console.log("Mean ms:",(elapsed/2000).toFixed(6));
console.log("Assertions:",assertions);
console.log("Attack score tests: PASS");
