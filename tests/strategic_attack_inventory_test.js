"use strict";

const assert=require("node:assert/strict");

const {
    evaluateAttackInventory:evaluate
}=require("../src/strategic_attack_inventory");

const {
    evaluateAttackScenarios
}=require("../src/strategic_attack_score");

const {
    getActions
}=require("../src/actions");

const {
    Pokemon,
    Generations
}=require("@smogon/calc");

const gen=Generations.get(4);

let assertions=0;

function equal(actual,expected) {
    assert.deepEqual(actual,expected);
    assertions++;
}

function check(condition,message) {
    assert.ok(condition,message);
    assertions++;
}

function near(actual,expected) {
    check(
        Number.isFinite(actual) &&
        Number.isFinite(expected) &&
        Math.abs(actual-expected)<1e-9,
        `${actual} != ${expected}`
    );
}

function pokemon(species,options={}) {
    const config={
        species,
        level:50,
        nature:"Hardy",
        ...options
    };

    const p=new Pokemon(gen,species,config);

    return {
        ...config,
        curHP:p.maxHP()
    };
}

function move(name,options={}) {
    return {
        move:name,
        pp:10,
        maxpp:10,
        disabled:false,
        ...options
    };
}

function request(moves,options={}) {
    return {
        side:{
            pokemon:[
                {
                    ident:"p1: Garchomp",
                    details:"Garchomp, L50",
                    condition:"184/184",
                    active:true
                },
                {
                    ident:"p1: Scizor",
                    details:"Scizor, L50",
                    condition:"100/100",
                    active:false
                },
                {
                    ident:"p1: Starmie",
                    details:"Starmie, L50",
                    condition:"100/100",
                    active:false
                }
            ]
        },

        active:[
            {
                moves,
                trapped:false,
                maybeTrapped:false
            }
        ],

        ...options
    };
}

const own=pokemon("Garchomp",{
    nature:"Jolly",
    ability:"Sand Veil",
    evs:{hp:4,atk:252,spe:252}
});

const scenarios=[
    {
        probability:0.6,

        enemy:pokemon("Heatran",{
            ability:"Flash Fire"
        }),

        enemyMove:"Flamethrower"
    },
    {
        probability:0.4,

        enemy:pokemon("Tyranitar",{
            ability:"Sand Stream"
        }),

        enemyMove:"Crunch"
    }
];

const fourMoves=[
    move("Earthquake"),
    move("Dragon Claw"),
    move("Stone Edge"),
    move("Fire Fang")
];

const input={
    request:request(fourMoves),
    own,
    scenarios
};

function verifyCoverage(result,req) {
    equal(
        result.inventory.legalActions,
        getActions(req)
    );

    equal(
        result.summary.managementCoverage,
        1
    );

    equal(
        result.summary.allActionsAccountedFor,
        true
    );

    equal(
        result.inventory.entries.some(
            entry=>entry.evaluationStatus==="pending"
        ),
        false
    );

    equal(result.executionAuthorized,false);
    equal(result.formalEvidenceAuthorized,false);
    equal(result.productionSelectionAuthorized,false);
    equal(result.diagnosticOnly,true);
}

function entry(result,action) {
    return result.inventory.entries.find(
        item=>item.action===action
    );
}

async function main() {
    console.log("=== FOUR MOVE INTEGRATION ===");

    const original=structuredClone(input);
    const result=await evaluate(input);

    verifyCoverage(result,input.request);

    equal(result.attackMetrics.length,4);
    equal(result.details.length,4);
    equal(result.inventory.entries.length,6);

    near(result.summary.evaluationCoverage,4/6);

    equal(result.diagnosticBestAction,null);

    equal(
        result.classification,
        "incomplete_diagnostic_evaluation"
    );

    for (let slot=1;slot<=4;slot++) {
        const action="move "+slot;
        const item=entry(result,action);

        equal(item.evaluationStatus,"evaluated");

        const direct=evaluateAttackScenarios({
            own,
            ownMove:fourMoves[slot-1].move,
            scenarios
        });

        near(item.score,direct.score);

        const metric=result.attackMetrics.find(
            item=>item.action===action
        );

        equal(metric.slot,slot);

        near(
            metric.expectedEnemyHPLoss,
            direct.expectedEnemyHPLoss
        );

        near(
            metric.expectedOwnHPLoss,
            direct.expectedOwnHPLoss
        );

        near(
            metric.enemyKOChance,
            direct.enemyKOChance
        );

        near(
            metric.ownKOChance,
            direct.ownKOChance
        );
    }

    for (const action of ["switch 2","switch 3"]) {
        equal(
            entry(result,action).evaluationStatus,
            "unsupported"
        );
    }

    equal(input,original);

    console.table(result.attackMetrics);

    console.log("Four move slots: 4/4 PASS");
    console.log("Four move integration: PASS");

    console.log("=== MIXED ACTION INVENTORY ===");

    const mixedRequest=request([
        move("Earthquake"),
        move("Swords Dance"),
        move("Hidden Power"),
        move("Dragon Claw")
    ]);

    const mixed=await evaluate({
        ...input,
        request:mixedRequest
    });

    verifyCoverage(mixed,mixedRequest);

    equal(
        entry(mixed,"move 1").evaluationStatus,
        "evaluated"
    );

    equal(
        entry(mixed,"move 2").category,
        "status_move"
    );

    equal(
        entry(mixed,"move 2").evaluationStatus,
        "unsupported"
    );

    equal(
        entry(mixed,"move 3").category,
        "complex_attack"
    );

    equal(
        entry(mixed,"move 3").evaluationStatus,
        "unsupported"
    );

    equal(
        entry(mixed,"move 4").evaluationStatus,
        "evaluated"
    );

    equal(mixed.attackMetrics.length,2);
    equal(mixed.diagnosticBestAction,null);

    console.log("Mixed action inventory: PASS");

    console.log("=== LEGAL MOVE FILTERING ===");

    const filteredRequest=request([
        move("Earthquake",{pp:0}),
        move("Dragon Claw",{disabled:true}),
        move("Stone Edge"),
        move("Fire Fang")
    ]);

    filteredRequest.active[0].trapped=true;

    const filtered=await evaluate({
        ...input,
        request:filteredRequest
    });

    verifyCoverage(filtered,filteredRequest);

    equal(
        filtered.inventory.legalActions,
        ["move 3","move 4"]
    );

    equal(filtered.details.length,2);
    equal(filtered.summary.allActionsEvaluated,true);

    check(
        ["move 3","move 4"].includes(
            filtered.diagnosticBestAction
        ),
        "Invalid diagnostic best action"
    );

    console.log("PP, disabled and trapped checks: PASS");

    console.log("=== UNSUPPORTED ENEMY ACTION ===");

    const blocked=await evaluate({
        ...input,

        scenarios:[
            {...scenarios[0],probability:0.5},
            {
                ...scenarios[1],
                probability:0.5,
                enemyMove:"Protect"
            }
        ]
    });

    verifyCoverage(blocked,input.request);

    equal(blocked.attackMetrics.length,0);
    equal(blocked.details.length,0);
    equal(blocked.diagnosticBestAction,null);

    for (let slot=1;slot<=4;slot++) {
        const item=entry(blocked,"move "+slot);

        equal(item.evaluationStatus,"unsupported");

        check(
            item.evaluationReason.includes(
                "enemy_action_not_supported"
            ),
            "Missing unsupported reason"
        );
    }

    const zeroWeight=await evaluate({
        ...input,

        scenarios:[
            {...scenarios[0],probability:1},
            {
                ...scenarios[1],
                probability:0,
                enemyMove:"Protect"
            }
        ]
    });

    equal(zeroWeight.attackMetrics.length,4);
    equal(zeroWeight.evaluatedScenarioCount,1);

    console.log("Unsupported scenario protection: PASS");

    console.log("=== EVALUATION FAILURE ISOLATION ===");

    const failed=await evaluate({
        ...input,

        scenarios:[
            {
                ...scenarios[0],
                probability:1,
                enemy:{
                    species:"Invalid Pokemon Species",
                    level:50
                }
            }
        ]
    });

    verifyCoverage(failed,input.request);

    equal(failed.attackMetrics.length,0);
    equal(failed.diagnosticBestAction,null);

    for (let slot=1;slot<=4;slot++) {
        equal(
            entry(failed,"move "+slot).evaluationStatus,
            "failed"
        );
    }

    equal(
        entry(failed,"switch 2").evaluationStatus,
        "unsupported"
    );

    const recovered=await evaluate(input);

    equal(recovered,result);

    console.log("Failure isolation and recovery: PASS");

    console.log("=== NON ATTACK PHASES ===");

    const forcedRequest=request(fourMoves,{
        forceSwitch:[true]
    });

    const forced=await evaluate({
        request:forcedRequest
    });

    verifyCoverage(forced,forcedRequest);

    equal(forced.details.length,0);
    equal(forced.inventory.entries.length,2);
    equal(forced.diagnosticBestAction,null);

    const previewRequest=request(fourMoves,{
        teamPreview:true
    });

    const preview=await evaluate({
        request:previewRequest
    });

    verifyCoverage(preview,previewRequest);

    equal(preview.details.length,0);
    equal(preview.inventory.entries.length,6);

    const waiting=await evaluate({
        request:{wait:true}
    });

    equal(waiting.inventory.entries.length,0);
    equal(waiting.diagnosticBestAction,null);
    equal(waiting.executionAuthorized,false);

    console.log("Non attack phases: PASS");

    console.log("=== INVALID SCENARIO INPUT ===");

    for (const probability of [
        -1,2,NaN,Infinity,0.5,
        1.0000000000000002
    ]) {
        await assert.rejects(
            ()=>evaluate({
                ...input,
                scenarios:[
                    {...scenarios[0],probability}
                ]
            })
        );

        assertions++;
    }

    await assert.rejects(
        ()=>evaluate({
            ...input,
            scenarios:[]
        })
    );

    assertions++;

    await assert.rejects(
        ()=>evaluate({
            ...input,
            scenarios:[
                {
                    ...scenarios[0],
                    probability:1,
                    calculations:{}
                }
            ]
        })
    );

    assertions++;

    console.log("Invalid scenario input: PASS");

    console.log("=== CONCURRENT EVALUATION ===");

    const concurrent=await Promise.all(
        Array.from(
            {length:32},
            ()=>evaluate(input)
        )
    );

    for (const item of concurrent) {
        equal(item,result);
    }

    console.log("Concurrent evaluations: 32/32");

    console.log("=== REPRODUCIBILITY ===");

    const repetitions=500;
    const start=performance.now();

    for (let i=0;i<repetitions;i++) {
        equal(await evaluate(input),result);
    }

    const elapsed=performance.now()-start;

    equal(input,original);

    console.log(
        "Deterministic inventory evaluations:",
        repetitions+"/"+repetitions
    );

    console.log(
        "Individual attack evaluations:",
        repetitions*4
    );

    console.log(
        "Mean inventory evaluation ms:",
        (elapsed/repetitions).toFixed(6)
    );

    console.log("Assertions:",assertions);
    console.log("STRATEGIC ATTACK INVENTORY: PASS");
}

main().catch(error=>{
    console.error(error);
    process.exitCode=1;
});
