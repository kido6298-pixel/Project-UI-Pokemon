"use strict";

const assert=require("node:assert/strict");

const {
    evaluateResidualSchedule,
    evaluateHandlerOrderedResidualSchedule
}=require("../src/gen4_residual_scheduler");

let passed=0;
let immutable=0;

function test(name,fn) {
    try {
        fn();
        passed++;
    } catch(error) {
        throw new Error(name+": "+error.message);
    }
}

function event(id,side,subOrder) {
    return {
        event:{
            id,order:10,subOrder,
            mode:"individual",side
        },
        priority:0,
        effectOrder:0
    };
}

function input(extra={}) {
    return {
        own:{
            species:"Blastoise",
            currentHP:90,maxHP:154
        },
        enemy:{
            species:"Blastoise",
            currentHP:90,maxHP:154
        },
        field:{},
        ownBench:0,
        enemyBench:0,
        orderEvidence:{
            events:[
                event("ol","own",4),
                event("el","enemy",4),
                event("ob","own",6),
                event("eb","enemy",6)
            ],
            speeds:{own:98,enemy:83},
            trickRoom:false,
            speedEvidenceConfirmed:true,
            handlerMetadataConfirmed:true
        },
        maxBranches:4096,
        ...extra
    };
}

function unchanged({state}) {
    return {
        status:"evaluated",
        outcomes:[{
            state,probability:1,reason:"unchanged"
        }]
    };
}

function run(i,resolver=unchanged) {
    const before=structuredClone(i);
    const result=evaluateHandlerOrderedResidualSchedule(
        i,resolver
    );
    assert.deepEqual(i,before);
    immutable++;
    return result;
}

function evaluated(i,resolver) {
    const r=run(i,resolver);
    assert.equal(r.status,"evaluated",JSON.stringify(r));
    assert.ok(Math.abs(r.probabilitySum-1)<1e-9);
    assert.equal(r.productionSelectionAuthorized,false);
    assert.equal(r.executionAuthorized,false);
    return r;
}

function kill({event,state}) {
    if (event.id==="ob" || event.id==="eb") {
        state[event.side].currentHP=0;
    }
    return unchanged({state});
}

test("legacy accepted",()=>{
    const i=input();
    const r=evaluateResidualSchedule({
        own:i.own,enemy:i.enemy,field:i.field,
        ownBench:0,enemyBench:0,
        schedule:i.orderEvidence.events.map(x=>x.event)
    },unchanged);
    assert.equal(r.status,"evaluated");
    assert.equal(r.orderSource,"caller_supplied");
});

test("legacy rejects modern order",()=>{
    const i=input();
    const events=i.orderEvidence.events;
    assert.throws(()=>evaluateResidualSchedule({
        own:i.own,enemy:i.enemy,field:i.field,
        ownBench:0,enemyBench:0,
        schedule:[0,2,1,3].map(n=>events[n].event)
    },unchanged),/Schedule is not ordered/);
});

test("legacy rejects bypass field",()=>{
    const i=input();
    assert.throws(()=>evaluateResidualSchedule({
        own:i.own,enemy:i.enemy,schedule:[],
        requireLegacyOrder:false
    },unchanged),/Unexpected/);
});

test("own faster",()=>{
    const r=evaluated(input());
    assert.deepEqual(
        r.outcomes[0].events.map(x=>x.id),
        ["ol","ob","el","eb"]
    );
});

test("enemy faster",()=>{
    const i=input();
    i.orderEvidence.speeds={own:83,enemy:98};
    const r=evaluated(i);
    assert.deepEqual(
        r.outcomes[0].handlerOrder,
        ["el","eb","ol","ob"]
    );
});

test("trick room",()=>{
    const i=input();
    i.orderEvidence.trickRoom=true;
    const r=evaluated(i);
    assert.deepEqual(
        r.outcomes[0].handlerOrder,
        ["el","eb","ol","ob"]
    );
});

test("independent ties",()=>{
    const i=input();
    i.orderEvidence.speeds={own:98,enemy:98};
    const r=evaluated(i);
    assert.equal(r.outcomes.length,4);
    assert.ok(r.outcomes.every(x=>x.probability===0.25));
    assert.equal(new Set(
        r.outcomes.map(x=>x.handlerOrder.join(","))
    ).size,4);
});

test("event metadata preserved",()=>{
    const i=input();
    const expected=new Map(
        i.orderEvidence.events.map(x=>[x.event.id,x.event])
    );
    evaluated(i,({event,state})=>{
        assert.deepEqual(event,expected.get(event.id));
        return unchanged({state});
    });
});

test("terminal own",()=>{
    const r=evaluated(input(),kill);
    assert.equal(r.lossChance,1);
    assert.equal(r.expectedEnemyHP,90);
    assert.equal(r.outcomes[0].events.length,2);
});

test("terminal enemy",()=>{
    const i=input();
    i.orderEvidence.speeds={own:83,enemy:98};
    const r=evaluated(i,kill);
    assert.equal(r.winChance,1);
    assert.equal(r.expectedOwnHP,90);
});

test("replacement",()=>{
    const r=evaluated(input({ownBench:1}),kill);
    assert.equal(r.winChance,1);
    assert.equal(r.expectedOwnHP,0);
});

test("ongoing replacement",()=>{
    const r=evaluated(input({ownBench:1}),args=>{
        if(args.event.id==="ob") {
            args.state.own.currentHP=0;
        }
        return unchanged(args);
    });
    assert.equal(r.ongoingChance,1);
    assert.equal(r.outcomes[0].replacementRequired.own,true);
});

test("tie terminal probability",()=>{
    const i=input();
    i.orderEvidence.speeds={own:98,enemy:98};
    const r=evaluated(i,kill);
    assert.equal(r.winChance,0.5);
    assert.equal(r.lossChance,0.5);
});

test("resolver probability multiplication",()=>{
    const i=input();
    i.orderEvidence.speeds={own:98,enemy:98};
    const r=evaluated(i,({event,state})=>{
        if(event.id!=="ol") return unchanged({state});
        const second=structuredClone(state);
        second.own.currentHP--;
        return {
            status:"evaluated",
            outcomes:[
                {state,probability:0.25,reason:"first"},
                {state:second,probability:0.75,reason:"second"}
            ]
        };
    });
    assert.equal(r.outcomes.length,8);
    assert.equal(r.expectedOwnHP,89.25);
});

test("unknown speed",()=>{
    const i=input();
    i.orderEvidence.speedEvidenceConfirmed=false;
    let calls=0;
    const r=run(i,args=>{
        calls++;
        return unchanged(args);
    });
    assert.equal(r.status,"held");
    assert.equal(calls,0);
});

test("unknown metadata",()=>{
    const i=input();
    i.orderEvidence.handlerMetadataConfirmed=false;
    assert.equal(run(i).status,"held");
});

test("unknown party",()=>{
    const r=run(input({ownBench:null}),kill);
    assert.equal(r.status,"held");
    assert.equal(r.outcomes.length,0);
});

test("resolver hold",()=>{
    const r=run(input(),()=>({status:"held"}));
    assert.equal(r.status,"held");
    assert.equal(r.outcomes.length,0);
});

test("small branch budget",()=>{
    const r=run(input({maxBranches:1}));
    assert.equal(r.status,"held");
});

test("global branch budget",()=>{
    const i=input();
    i.orderEvidence.speeds={own:98,enemy:98};
    const full=evaluated(i);
    i.maxBranches=full.generatedBranches-1;
    assert.equal(run(i).status,"held");
});

test("invalid budget",()=>{
    assert.equal(
        run(input({maxBranches:0})).status,
        "held"
    );
});

test("unknown input field",()=>{
    assert.equal(
        run(input({bypass:true})).status,
        "held"
    );
});

test("initial terminal",()=>{
    const i=input();
    i.own.currentHP=0;
    let calls=0;
    const r=evaluated(i,args=>{
        calls++;
        return unchanged(args);
    });
    assert.equal(r.lossChance,1);
    assert.equal(calls,0);
});

test("determinism",()=>{
    const i=input();
    i.orderEvidence.speeds={own:98,enemy:98};
    const expected=evaluated(i);
    for(let n=0;n<300;n++) {
        assert.deepEqual(evaluated(i),expected);
    }
});

console.log("Core tests: "+passed+"/24 PASS");
console.log("Input immutability: "+immutable+" PASS");
console.log("Deterministic checks: 300/300 PASS");
console.log("RESIDUAL_ORDERED_SCHEDULE_TEST: PASS");
