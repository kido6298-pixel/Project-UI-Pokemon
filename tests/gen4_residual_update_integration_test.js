"use strict";

const assert = require("node:assert/strict");

const {
    evaluateResidualUpdateIntegration
} = require("../src/gen4_residual_update_integration");

let core = 0;
let immutability = 0;

function pokemon(extra = {}) {
    return {
        species:"Blastoise",
        memberId:"own-1",
        currentHP:100,
        maxHP:154,
        baseMaxHP:154,
        types:["Water"],
        item:"",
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

function controls() {
    return {
        own:{
            externalConsumptionBlocked:false,
            externalBoostInteraction:false
        },
        enemy:{
            externalConsumptionBlocked:false,
            externalBoostInteraction:false
        }
    };
}

function fixture(
    own = {},
    enemy = {},
    field = {},
    extra = {}
) {
    return {
        state:{
            own:pokemon(own),
            enemy:pokemon({
                memberId:"enemy-1",
                ...enemy
            }),
            field:{
                weather:"none",
                weatherSuppressed:false,
                ...field
            }
        },
        ownBench:0,
        enemyBench:0,
        residualOrder:["own","enemy"],
        speeds:{
            before_residual:{
                own:100,enemy:90
            },
            after_residual:{
                own:100,enemy:90
            }
        },
        controls:{
            before_residual:controls(),
            after_residual:controls()
        },
        boundariesConfirmed:true,
        coverageConfirmed:true,
        maxBranches:4096,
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

function run(input) {
    const original = structuredClone(input);

    const result =
        evaluateResidualUpdateIntegration(input);

    assert.deepEqual(input,original);
    immutability++;

    return result;
}

function evaluated(input) {
    const result = run(input);

    assert.equal(
        result.status,"evaluated",
        JSON.stringify(result)
    );

    assert.ok(
        Math.abs(result.probabilitySum-1) < 1e-9
    );

    return result;
}

test("neutral integration",()=>{
    const result = evaluated(fixture());

    assert.equal(result.outcomes.length,1);
    assert.equal(result.expectedOwnHP,100);
    assert.equal(result.expectedEnemyHP,100);

    assert.deepEqual(
        result.outcomes[0].phases.map(
            p=>p.phase
        ),
        [
            "before_residual",
            "residual",
            "after_residual"
        ]
    );
});

test("complete residual schedule",()=>{
    const result = evaluated(fixture());

    assert.equal(
        result.outcomes[0].phases[1].events.length,
        17
    );
});

test("burn damage",()=>{
    const result = evaluated(
        fixture({status:"brn"})
    );

    assert.equal(result.expectedOwnHP,81);
});

test("leftovers before burn",()=>{
    const result = evaluated(
        fixture({
            item:"leftovers",
            status:"brn"
        })
    );

    assert.equal(result.expectedOwnHP,90);
});

test("sand damage",()=>{
    const result = evaluated(
        fixture({}, {}, {
            weather:"sandstorm"
        })
    );

    assert.equal(result.expectedOwnHP,91);
    assert.equal(result.expectedEnemyHP,91);
});

test("berry after burn",()=>{
    const result = evaluated(
        fixture({
            currentHP:90,
            status:"brn",
            item:"sitrusberry"
        })
    );

    assert.equal(result.expectedOwnHP,109);
    assert.equal(
        result.outcomes[0].state.own.item,""
    );
});

test("flavor berry branches after burn",()=>{
    const result = evaluated(
        fixture({
            currentHP:90,
            status:"brn",
            item:"figyberry",
            nature:"Bold"
        })
    );

    assert.equal(result.outcomes.length,4);

    for (const branch of result.outcomes) {
        assert.equal(branch.probability,0.25);
        assert.equal(branch.state.own.currentHP,90);
        assert.equal(branch.state.own.confused,true);
    }
});

test("Starf after poison",()=>{
    const result = evaluated(
        fixture({
            currentHP:50,
            status:"psn",
            item:"starfberry"
        })
    );

    assert.equal(result.outcomes.length,5);

    for (const branch of result.outcomes) {
        assert.equal(branch.probability,0.2);
        assert.equal(branch.state.own.currentHP,31);
        assert.equal(branch.state.own.item,"");
    }
});

test("pre-residual speed evidence change held",()=>{
    const result = run(
        fixture({
            currentHP:30,
            item:"salacberry"
        })
    );

    assert.equal(result.status,"held");

    assert.equal(
        result.reason,
        "effective_speed_reconfirmation_required"
    );
});

test("pre-residual item change held conservatively",()=>{
    const result = run(
        fixture({
            currentHP:60,
            item:"sitrusberry"
        })
    );

    assert.equal(result.status,"held");
});

test("embargo expiration requires reconfirmation",()=>{
    const result = run(
        fixture({
            currentHP:60,
            item:"sitrusberry",
            embargo:true,
            volatiles:{
                embargo:{
                    active:true,
                    duration:1
                }
            }
        })
    );

    assert.equal(result.status,"held");

    assert.equal(
        result.reason,
        "effective_speed_reconfirmation_required"
    );
});

test("ongoing embargo preserves item",()=>{
    const result = evaluated(
        fixture({
            currentHP:60,
            item:"sitrusberry",
            embargo:true,
            volatiles:{
                embargo:{
                    active:true,
                    duration:2
                }
            }
        })
    );

    assert.equal(
        result.outcomes[0].state.own.item,
        "sitrusberry"
    );

    assert.equal(
        result.outcomes[0].state.own
            .volatiles.embargo.duration,
        1
    );
});

test("orb status change held conservatively",()=>{
    const result = run(
        fixture({item:"flameorb"})
    );

    assert.equal(result.status,"held");
});

test("lethal burn prevents berry",()=>{
    const result = evaluated(
        fixture({
            currentHP:10,
            status:"brn",
            item:"sitrusberry",
            itemSuppressed:true
        })
    );

    assert.equal(result.lossChance,1);

    const branch = result.outcomes[0];

    assert.equal(branch.state.own.currentHP,0);
    assert.equal(
        branch.state.own.item,"sitrusberry"
    );

    assert.deepEqual(
        branch.phases.map(p=>p.phase),
        ["before_residual","residual"]
    );
});

test("replacement required",()=>{
    const result = evaluated(
        fixture({
            currentHP:10,
            status:"brn"
        },{},{},{
            ownBench:1
        })
    );

    assert.equal(result.ongoingChance,1);

    assert.equal(
        result.outcomes[0].replacementRequired.own,
        true
    );
});

test("initial terminal skips all phases",()=>{
    const result = evaluated(
        fixture({
            currentHP:0,
            fainted:true
        })
    );

    assert.equal(result.lossChance,1);
    assert.deepEqual(
        result.outcomes[0].phases,[]
    );
});

test("unknown bench held",()=>{
    const result = run(
        fixture({
            currentHP:0,
            fainted:true
        },{},{},{
            ownBench:null
        })
    );

    assert.equal(result.status,"held");
});

test("atomic weather draw",()=>{
    const result = evaluated(
        fixture({
            currentHP:5
        },{
            currentHP:5
        },{
            weather:"sandstorm"
        })
    );

    assert.equal(result.drawChance,1);
});

test("unconfirmed boundaries held",()=>{
    assert.equal(
        run(fixture({},{},{},{
            boundariesConfirmed:false
        })).status,
        "held"
    );
});

test("unconfirmed coverage held",()=>{
    assert.equal(
        run(fixture({},{},{},{
            coverageConfirmed:false
        })).status,
        "held"
    );
});

test("global branch budget",()=>{
    const result = run(
        fixture({},{},{},{
            maxBranches:1
        })
    );

    assert.equal(result.status,"held");
});

test("unknown projection held",()=>{
    assert.equal(
        run(fixture({
            itemSuppressed:"unknown"
        })).status,
        "held"
    );
});

test("unknown residual order held",()=>{
    assert.equal(
        run(fixture({},{},{},{
            residualOrder:["own","own"]
        })).status,
        "held"
    );
});

test("equal speed update branches",()=>{
    const input = fixture();

    input.speeds.before_residual.enemy = 100;
    input.speeds.after_residual.enemy = 100;

    const result = evaluated(input);

    assert.equal(result.outcomes.length,4);

    for (const branch of result.outcomes) {
        assert.equal(branch.probability,0.25);
    }
});

test("unrelated state preserved",()=>{
    const result = evaluated(
        fixture({
            metadata:{value:[1,2,3]}
        })
    );

    assert.deepEqual(
        result.outcomes[0].state.own.metadata,
        {value:[1,2,3]}
    );
});

test("diagnostic authorization boundaries",()=>{
    const result = evaluated(fixture());

    assert.equal(result.diagnosticOnly,true);

    for (const key of [
        "executionAuthorized",
        "formalEvidenceAuthorized",
        "productionSelectionAuthorized",
        "liveStateMutationApplied",
        "naturalTriggerTimingCalculated",
        "effectiveSpeedCalculated",
        "residualCalculated",
        "turnOutcomeCalculated",
        "battleResultCalculated"
    ]) {
        assert.equal(result[key],false);
    }
});

assert.equal(core,26);

const input = fixture({
    currentHP:90,
    status:"brn",
    item:"figyberry",
    nature:"Bold"
});

const baseline = evaluated(input);

for (let i=0;i<100;i++) {
    assert.deepEqual(
        evaluated(input),
        baseline
    );
}

console.log("Core tests: "+core+"/"+core+" PASS");
console.log("Input immutability: "+immutability+" PASS");
console.log("Deterministic checks: 100/100 PASS");
console.log("RESIDUAL_UPDATE_INTEGRATION_TEST: PASS");
