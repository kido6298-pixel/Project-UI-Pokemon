"use strict";

const assert=require("node:assert/strict");

const {
    evaluateSpecialAttack,
    evaluateSpecialAttackScenarios
}=require("../src/gen4_special_attack_score");

const {
    predictSpecialAttackTurn
}=require("../src/gen4_special_attack_turn");

const {
    scoreAttackPrediction
}=require("../src/strategic_attack_score");

const {
    DEFAULT_WEIGHTS
}=require("../src/strategic_action_score");

function pokemon(species,options={}){
    return {
        species,
        config:{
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
        }
    };
}

const own=pokemon("Bronzong",{
    ability:"Levitate",
    nature:"Brave",
    ivs:{
        hp:31,atk:31,def:31,
        spa:31,spd:31,spe:0
    }
});

const enemy=pokemon("Tyranitar",{
    ability:"Sand Stream"
});

const base={
    own,
    enemy,
    ownMove:"Gyro Ball",
    enemyMove:"Crunch"
};

function near(a,b,label){
    assert.ok(
        Number.isFinite(a) &&
        Number.isFinite(b) &&
        Math.abs(a-b)<1e-9,
        `${label}: ${a} != ${b}`
    );
}

function checkFlags(result){
    assert.equal(result.diagnosticOnly,true);
    assert.equal(result.executionAuthorized,false);
    assert.equal(result.formalEvidenceAuthorized,false);
    assert.equal(
        result.productionSelectionAuthorized,
        false
    );
}

const cases=[
    ["earthquake",{...base,ownMove:"Earthquake"}],
    ["gyro_ball",base],
    ["grass_knot",{...base,ownMove:"Grass Knot"}],
    ["low_kick",{...base,ownMove:"Low Kick"}],
    ["hidden_power",{...base,ownMove:"Hidden Power"}],
    ["typed_hidden_power",{
        ...base,ownMove:"Hidden Power Ice"
    }],
    ["seismic_toss",{...base,ownMove:"Seismic Toss"}],
    ["night_shade",{...base,ownMove:"Night Shade"}],
    ["dragon_rage",{...base,ownMove:"Dragon Rage"}],
    ["sonic_boom",{...base,ownMove:"Sonic Boom"}],
    ["enemy_special",{...base,enemyMove:"Low Kick"}],
    ["both_gyro",{...base,enemyMove:"Gyro Ball"}],
    ["trick_room",{...base,trickRoom:true}],
    ["priority",{...base,ownMove:"Bullet Punch"}],
    ["enemy_ko",{
        ...base,
        ownMove:"Seismic Toss",
        trickRoom:true,
        enemy:pokemon("Tyranitar",{curHP:1})
    }],
    ["own_ko",{
        ...base,
        own:pokemon("Bronzong",{curHP:1})
    }],
    ["immunity",{
        ...base,
        ownMove:"Seismic Toss",
        enemy:pokemon("Gengar"),
        enemyMove:"Shadow Ball"
    }],
    ["accuracy",{...base,ownMove:"Stone Edge"}],
    ["burn",{
        ...base,
        own:{
            ...own,
            config:{...own.config,status:"brn"}
        }
    }],
    ["speed_tie",{
        own:pokemon("Bronzong"),
        enemy:pokemon("Bronzong"),
        ownMove:"Gyro Ball",
        enemyMove:"Gyro Ball"
    }]
];

const results=new Map();

for(const [label,input] of cases){
    const before=structuredClone(input);

    const result=evaluateSpecialAttack(input);

    assert.equal(result.status,"evaluated",label);
    checkFlags(result);

    const prediction=predictSpecialAttackTurn(input);

    const reference=scoreAttackPrediction(
        prediction,
        DEFAULT_WEIGHTS
    );

    near(result.score,reference.score,label);

    assert.deepEqual(
        result.components,
        reference.components
    );

    for(const key of [
        "expectedOwnHP",
        "expectedEnemyHP",
        "expectedOwnHPLoss",
        "expectedEnemyHPLoss",
        "ownKOChance",
        "enemyKOChance"
    ]){
        near(result[key],reference[key],key);
    }

    near(
        result.firstChance,
        prediction.order.firstChance,
        "firstChance"
    );

    assert.deepEqual(result.prediction,prediction);
    assert.deepEqual(input,before);

    results.set(label,result);

    console.log(
        `${label}: PASS score=${result.score.toFixed(6)}`
    );
}

assert.deepEqual(
    results.get("hidden_power").components,
    results.get("typed_hidden_power").components
);

near(
    results.get("enemy_ko").enemyKOChance,
    1,
    "guaranteed enemy KO"
);

near(
    results.get("own_ko").ownKOChance,
    1,
    "guaranteed own KO"
);

near(
    results.get("immunity").expectedEnemyHPLoss,
    0,
    "immunity"
);

near(
    results.get("speed_tie").firstChance,
    0.5,
    "speed tie"
);

console.log("Common score compatibility: PASS");

const scenarioInput={
    own,
    ownMove:"Gyro Ball",
    scenarios:[
        {
            probability:0.6,
            enemy,
            enemyMove:"Crunch"
        },
        {
            probability:0.4,
            enemy:pokemon("Garchomp"),
            enemyMove:"Earthquake"
        }
    ]
};

const scenarioBefore=structuredClone(scenarioInput);

const weighted=evaluateSpecialAttackScenarios(
    scenarioInput
);

assert.equal(weighted.status,"evaluated");
assert.equal(weighted.scenarioCount,2);
checkFlags(weighted);

const a=evaluateSpecialAttack(base);

const b=evaluateSpecialAttack({
    own,
    ownMove:"Gyro Ball",
    enemy:pokemon("Garchomp"),
    enemyMove:"Earthquake"
});

for(const key of [
    "score",
    "expectedOwnHP",
    "expectedEnemyHP",
    "expectedOwnHPLoss",
    "expectedEnemyHPLoss",
    "ownKOChance",
    "enemyKOChance",
    "firstChance"
]){
    near(
        weighted[key],
        0.6*a[key]+0.4*b[key],
        key
    );
}

assert.deepEqual(scenarioInput,scenarioBefore);

console.log("Weighted enemy scenarios: PASS");

const held=evaluateSpecialAttack({
    ...base,
    enemyMove:"Protect"
});

assert.equal(held.status,"held");
assert.equal(held.score,null);
checkFlags(held);

const unknownOrder=evaluateSpecialAttack({
    ...base,
    enemy:pokemon("Tyranitar",{
        item:"Quick Claw"
    })
});

assert.equal(unknownOrder.status,"held");
assert.equal(unknownOrder.score,null);
checkFlags(unknownOrder);

const incomplete=evaluateSpecialAttackScenarios({
    ...scenarioInput,
    scenarios:[
        scenarioInput.scenarios[0],
        {
            ...scenarioInput.scenarios[1],
            enemyMove:"Protect"
        }
    ]
});

assert.equal(incomplete.status,"held");
assert.equal(incomplete.score,null);
assert.equal(incomplete.heldScenarioCount,1);
checkFlags(incomplete);

const zeroWeight=evaluateSpecialAttackScenarios({
    ...scenarioInput,
    scenarios:[
        {
            ...scenarioInput.scenarios[0],
            probability:1
        },
        {
            ...scenarioInput.scenarios[1],
            probability:0,
            enemyMove:"Protect"
        }
    ]
});

assert.equal(zeroWeight.status,"evaluated");
assert.equal(zeroWeight.scenarioCount,1);
near(zeroWeight.score,a.score,"zero weight");

console.log("Held scenario protection: PASS");
console.log("Zero weight exclusion: PASS");

const customWeights={
    ...DEFAULT_WEIGHTS,
    damage:2,
    survival:3
};

const custom=evaluateSpecialAttack({
    ...base,
    weights:customWeights
});

near(
    custom.score,
    scoreAttackPrediction(
        predictSpecialAttackTurn(base),
        customWeights
    ).score,
    "custom weights"
);

console.log("Custom score weights: PASS");

const invalid=[
    ["null",()=>evaluateSpecialAttack(null)],
    ["score_override",()=>evaluateSpecialAttack({
        ...base,score:999
    })],
    ["roll_override",()=>evaluateSpecialAttack({
        ...base,ownRolls:[999]
    })],
    ["prediction_override",()=>evaluateSpecialAttack({
        ...base,prediction:{}
    })],
    ["invalid_weights",()=>evaluateSpecialAttack({
        ...base,
        weights:{...DEFAULT_WEIGHTS,damage:-1}
    })],
    ["empty_scenarios",()=>evaluateSpecialAttackScenarios({
        ...scenarioInput,scenarios:[]
    })],
    ["negative_probability",()=>evaluateSpecialAttackScenarios({
        ...scenarioInput,
        scenarios:[
            {...scenarioInput.scenarios[0],probability:-1}
        ]
    })],
    ["excess_probability",()=>evaluateSpecialAttackScenarios({
        ...scenarioInput,
        scenarios:[
            {...scenarioInput.scenarios[0],probability:1.1}
        ]
    })],
    ["nan_probability",()=>evaluateSpecialAttackScenarios({
        ...scenarioInput,
        scenarios:[
            {...scenarioInput.scenarios[0],probability:NaN}
        ]
    })],
    ["incorrect_sum",()=>evaluateSpecialAttackScenarios({
        ...scenarioInput,
        scenarios:[
            {...scenarioInput.scenarios[0],probability:0.5}
        ]
    })],
    ["scenario_override",()=>evaluateSpecialAttackScenarios({
        ...scenarioInput,
        scenarios:[
            {
                ...scenarioInput.scenarios[0],
                probability:1,
                calculations:{}
            }
        ]
    })],
    ["own_override",()=>evaluateSpecialAttackScenarios({
        ...scenarioInput,
        scenarios:[
            {
                ...scenarioInput.scenarios[0],
                probability:1,
                own:enemy
            }
        ]
    })]
];

for(const [label,fn] of invalid){
    assert.throws(fn,undefined,label);
    console.log(`Rejected ${label}: PASS`);
}

const changed=evaluateSpecialAttack(base);

changed.prediction.outcomes.length=0;
changed.prediction.outgoing.rolls.length=0;

assert.deepEqual(
    evaluateSpecialAttack(base),
    results.get("gyro_ball")
);

console.log("Mutation isolation: PASS");

const start=performance.now();
let count=0;

for(let round=0;round<100;round++){
    for(const [label,input] of cases){
        assert.deepEqual(
            evaluateSpecialAttack(input),
            results.get(label),
            label
        );

        count++;
    }

    assert.deepEqual(
        evaluateSpecialAttackScenarios(scenarioInput),
        weighted
    );

    count++;
}

assert.equal(count,2100);

console.log("Single attack cases:",cases.length);
console.log("Invalid inputs:",invalid.length);
console.log("Deterministic evaluations:",count);
console.log(
    "Mean evaluation ms:",
    ((performance.now()-start)/count).toFixed(6)
);

console.log("GEN4 SPECIAL ATTACK SCORE: PASS");
