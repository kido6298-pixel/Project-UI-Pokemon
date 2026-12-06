"use strict";

const assert = require("node:assert/strict");
const {Battle} = require("pokemon-showdown");

const {
    compareResidualHandlers,
    evaluateResidualHandlerOrder
} = require("../src/gen4_residual_handler_order");

let passed = 0;
let immutable = 0;

function test(name,fn) {
    try {
        fn();
        passed++;
    } catch(error) {
        console.error("FAIL:",name);
        throw error;
    }
}

function event(
    id,side,subOrder,
    order=10,priority=0,effectOrder=0
) {
    return {
        event:{
            id,side,subOrder,order,
            mode:side===null ? "atomic" : "individual"
        },
        priority,effectOrder
    };
}

function fixture() {
    return {
        events:[
            event("ol","own",4),
            event("el","enemy",4),
            event("ob","own",6),
            event("eb","enemy",6)
        ],
        speeds:{own:98,enemy:83},
        trickRoom:false,
        speedEvidenceConfirmed:true,
        handlerMetadataConfirmed:true,
        maxBranches:4096
    };
}

function evaluate(input) {
    const before = structuredClone(input);
    const result = evaluateResidualHandlerOrder(input);

    assert.deepEqual(input,before);
    immutable++;

    return result;
}

function order(input,expected) {
    const result = evaluate(input);

    assert.equal(result.status,"evaluated");
    assert.equal(result.outcomes.length,1);
    assert.deepEqual(result.outcomes[0].order,expected);
    assert.equal(result.probabilitySum,1);

    return result;
}

function expectHeld(change,reason) {
    const input = fixture();
    change(input);

    const result = evaluate(input);

    assert.equal(result.status,"held");
    assert.equal(result.reason,reason);
    assert.deepEqual(result.outcomes,[]);
    assert.equal(result.handlerOrderCalculated,false);
}

test("Own faster",()=>{
    order(fixture(),["ol","ob","el","eb"]);
});

test("Enemy faster",()=>{
    const input=fixture();
    input.speeds={own:83,enemy:98};
    order(input,["el","eb","ol","ob"]);
});

test("Trick Room",()=>{
    const input=fixture();
    input.trickRoom=true;

    const result=order(
        input,["el","eb","ol","ob"]
    );

    assert.deepEqual(
        result.signedSpeeds,
        {own:-98,enemy:-83}
    );
});

test("Independent equal groups",()=>{
    const input=fixture();
    input.speeds.enemy=98;

    const result=evaluate(input);

    assert.equal(result.status,"evaluated");
    assert.equal(result.outcomes.length,4);
    assert.equal(result.tieGroups.length,2);
    assert.equal(result.probabilitySum,1);

    const actual=result.outcomes.map(
        x=>x.order.join(",")
    ).sort();

    assert.deepEqual(actual,[
        "ol,el,ob,eb",
        "ol,el,eb,ob",
        "el,ol,ob,eb",
        "el,ol,eb,ob"
    ].sort());

    assert.ok(result.outcomes.every(
        x=>x.probability===0.25
    ));
});

test("Equal speed in Trick Room",()=>{
    const input=fixture();
    input.speeds.enemy=98;
    input.trickRoom=true;

    const result=evaluate(input);

    assert.equal(result.outcomes.length,4);
    assert.equal(result.probabilitySum,1);
});

test("Weather precedes individual handlers",()=>{
    const input=fixture();
    input.events.push(
        event("weather",null,0,8)
    );

    order(input,[
        "weather","ol","ob","el","eb"
    ]);
});

test("Priority precedes speed",()=>{
    const input=fixture();
    input.events[1].priority=1;

    order(input,["el","ol","ob","eb"]);
});

test("Effect order breaks complete tie",()=>{
    const input=fixture();
    input.speeds.enemy=98;
    input.events[0].effectOrder=2;
    input.events[1].effectOrder=1;
    input.events[2].effectOrder=1;
    input.events[3].effectOrder=2;

    order(input,["el","ol","ob","eb"]);
});

test("Three-way tie",()=>{
    const input=fixture();

    input.events=[
        event("a","own",4),
        event("b","own",4),
        event("c","own",4)
    ];

    const result=evaluate(input);

    assert.equal(result.outcomes.length,6);
    assert.equal(
        new Set(result.outcomes.map(
            x=>x.order.join(",")
        )).size,6
    );

    assert.ok(
        Math.abs(result.probabilitySum-1)<1e-12
    );
});

test("Empty schedule",()=>{
    const input=fixture();
    input.events=[];
    order(input,[]);
});

test("Exact branch budget",()=>{
    const input=fixture();
    input.speeds.enemy=98;
    input.maxBranches=4;

    assert.equal(
        evaluate(input).generatedBranches,4
    );
});

test("Insufficient branch budget",()=>{
    expectHeld(input=>{
        input.speeds.enemy=98;
        input.maxBranches=3;
    },"branch_budget_exceeded");
});

test("Large tie held before expansion",()=>{
    expectHeld(input=>{
        input.events=Array.from(
            {length:30},
            (_,i)=>event("e"+i,"own",4)
        );
    },"branch_budget_exceeded");
});

test("Unknown speed evidence",()=>{
    expectHeld(input=>{
        input.speedEvidenceConfirmed=false;
    },"order_evidence_unconfirmed");
});

test("Unknown handler metadata",()=>{
    expectHeld(input=>{
        input.handlerMetadataConfirmed=false;
    },"order_evidence_unconfirmed");
});

test("Unknown Trick Room",()=>{
    expectHeld(input=>{
        input.trickRoom=null;
    },"invalid_speed_evidence");
});

test("Negative unsigned speed",()=>{
    expectHeld(input=>{
        input.speeds.own=-98;
    },"invalid_speed_evidence");
});

test("Zero speed",()=>{
    expectHeld(input=>{
        input.speeds.enemy=0;
    },"invalid_speed_evidence");
});

test("Duplicate event",()=>{
    expectHeld(input=>{
        input.events[1].event.id="ol";
    },"invalid_event_id");
});

test("Invalid individual side",()=>{
    expectHeld(input=>{
        input.events[0].event.side="field";
    },"invalid_event_side");
});

test("Invalid atomic side",()=>{
    expectHeld(input=>{
        input.events[0].event.mode="atomic";
    },"invalid_atomic_side");
});

test("Invalid priority",()=>{
    expectHeld(input=>{
        input.events[0].priority=NaN;
    },"invalid_handler_priority");
});

test("Missing metadata",()=>{
    expectHeld(input=>{
        delete input.events[0].effectOrder;
    },"invalid_handler_metadata");
});

test("Unknown event property",()=>{
    expectHeld(input=>{
        input.events[0].event.extra=true;
    },"invalid_event");
});

test("Invalid branch limit",()=>{
    expectHeld(input=>{
        input.maxBranches=100001;
    },"invalid_branch_budget");
});

test("Diagnostic authorization",()=>{
    const result=evaluate(fixture());

    assert.equal(result.diagnosticOnly,true);
    assert.equal(result.handlerOrderCalculated,true);

    for(const key of [
        "naturalTriggerTimingCalculated",
        "effectiveSpeedCalculated",
        "residualCalculated",
        "exactRngCalculated",
        "liveStateMutationApplied",
        "executionAuthorized",
        "formalEvidenceAuthorized",
        "productionSelectionAuthorized",
        "turnOutcomeCalculated",
        "battleResultCalculated"
    ]) {
        assert.equal(result[key],false,key);
    }
});

test("Independent output schedules",()=>{
    const input=fixture();
    input.speeds.enemy=98;

    const result=evaluate(input);

    result.outcomes[0].schedule[0].id="changed";

    assert.ok(
        result.outcomes.slice(1).every(
            outcome=>outcome.schedule.every(
                e=>e.id!=="changed"
            )
        )
    );
});

const battle=new Battle({
    formatid:"gen4customgame"
});

let comparatorChecks=0;

try {
    test("Showdown comparator agreement",()=>{
        const handlers=[];

        for(const order of [8,10,12]) {
            for(const priority of [-1,0,1]) {
                for(const speed of [-98,-83,0,83,98]) {
                    for(const subOrder of [0,4,6]) {
                        for(const effectOrder of [0,1]) {
                            handlers.push({
                                order,priority,speed,
                                subOrder,effectOrder
                            });
                        }
                    }
                }
            }
        }

        for(const a of handlers) {
            for(const b of handlers) {
                assert.equal(
                    Math.sign(compareResidualHandlers(a,b)),
                    Math.sign(battle.comparePriority(a,b))
                );
                comparatorChecks++;
            }
        }
    });
} finally {
    battle.destroy();
}

let deterministic=0;

test("Deterministic enumeration",()=>{
    for(let i=0;i<300;i++) {
        const input=fixture();

        input.speeds.own=50+(i%30);
        input.speeds.enemy=50+((i*7)%30);
        input.trickRoom=i%2===0;

        assert.deepEqual(
            evaluate(input),
            evaluate(input)
        );

        deterministic++;
    }
});

assert.equal(passed,29);
assert.equal(comparatorChecks,72900);
assert.equal(deterministic,300);

console.log("Core tests: "+passed+"/29 PASS");
console.log("Showdown comparator checks: "+
    comparatorChecks+"/72900 PASS");
console.log("Input immutability: "+immutable+" PASS");
console.log("Deterministic checks: "+
    deterministic+"/300 PASS");
console.log("RESIDUAL_HANDLER_ORDER_TEST: PASS");
