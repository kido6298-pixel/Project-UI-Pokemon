"use strict";

const assert = require("node:assert/strict");

const {
    evaluateResidualSchedule:evaluate
} = require("../src/gen4_residual_scheduler");

function pokemon(currentHP = 100) {
    return {
        species:"Blastoise",
        currentHP,
        maxHP:154,
        status:"",
        item:"",
        ability:"torrent"
    };
}

function event(
    id,
    side = "own",
    order = 10,
    subOrder = 6,
    mode = "individual"
) {
    return {id,side,order,subOrder,mode};
}

function input(
    schedule = [],
    ownHP = 100,
    enemyHP = 100,
    ownBench = 0,
    enemyBench = 0
) {
    return {
        own:pokemon(ownHP),
        enemy:pokemon(enemyHP),
        field:{weather:"none"},
        ownBench,
        enemyBench,
        schedule
    };
}

function damage(p, amount) {
    p.currentHP = Math.max(
        0,p.currentHP-amount
    );
}

function resolved(state, reason = "synthetic_damage") {
    return {
        status:"evaluated",
        outcomes:[{
            state,
            probability:1,
            reason
        }]
    };
}

function resolver({event,state}) {
    if (event.mode === "atomic") {
        damage(state.own,10);
        damage(state.enemy,10);
    } else {
        damage(state[event.side],10);
    }

    return resolved(state);
}

function never() {
    throw new Error("Unexpected resolver invocation");
}

let passed = 0;

function test(name, fn) {
    fn();
    passed++;
    console.log("PASS:",name);
}

test("empty schedule",() => {
    const r = evaluate(input(),never);
    assert.equal(r.status,"evaluated");
    assert.equal(r.ongoingChance,1);
    assert.equal(r.expectedOwnHP,100);
});

test("individual event",() => {
    const r = evaluate(
        input([event("burn")]),resolver
    );

    assert.equal(r.expectedOwnHP,90);
    assert.equal(r.expectedEnemyHP,100);
});

test("atomic double final faint",() => {
    const r = evaluate(
        input([
            event("weather",null,8,0,"atomic")
        ],5,5),
        resolver
    );

    assert.equal(r.drawChance,1);
    assert.equal(r.expectedOwnHP,0);
    assert.equal(r.expectedEnemyHP,0);
});

test("individual own first terminal stop",() => {
    const r = evaluate(
        input([
            event("own_burn","own"),
            event("enemy_burn","enemy")
        ],5,5),
        resolver
    );

    assert.equal(r.lossChance,1);
    assert.equal(r.expectedEnemyHP,5);
    assert.equal(r.outcomes[0].events.length,1);
});

test("individual enemy first terminal stop",() => {
    const r = evaluate(
        input([
            event("enemy_burn","enemy"),
            event("own_burn","own")
        ],5,5),
        resolver
    );

    assert.equal(r.winChance,1);
    assert.equal(r.expectedOwnHP,5);
});

test("atomic double faint with reserves",() => {
    const r = evaluate(
        input([
            event("weather",null,8,0,"atomic")
        ],5,5,1,1),
        resolver
    );

    assert.equal(r.ongoingChance,1);

    assert.deepEqual(
        r.outcomes[0].replacementRequired,
        {own:true,enemy:true}
    );
});

test("atomic double faint own reserve only",() => {
    const r = evaluate(
        input([
            event("weather",null,8,0,"atomic")
        ],5,5,1,0),
        resolver
    );

    assert.equal(r.winChance,1);

    assert.deepEqual(
        r.outcomes[0].replacementRequired,
        {own:false,enemy:false}
    );
});

test("individual double faint with reserves",() => {
    const r = evaluate(
        input([
            event("own_burn","own"),
            event("enemy_burn","enemy")
        ],5,5,1,1),
        resolver
    );

    assert.equal(r.ongoingChance,1);
    assert.equal(r.expectedOwnHP,0);
    assert.equal(r.expectedEnemyHP,0);
});

test("already terminal before residual",() => {
    const r = evaluate(
        input([event("burn")],0,100),
        never
    );

    assert.equal(r.lossChance,1);
    assert.equal(r.outcomes[0].events.length,0);
});

test("skip fainted active with reserve",() => {
    const r = evaluate(
        input([event("burn")],0,100,1,0),
        never
    );

    assert.equal(r.ongoingChance,1);

    assert.equal(
        r.outcomes[0].events[0].reason,
        "target_already_fainted"
    );
});

test("unknown bench with living active",() => {
    const r = evaluate(
        input([],100,100,null,null),
        never
    );

    assert.equal(r.ongoingChance,1);
});

test("unknown bench after faint holds",() => {
    const r = evaluate(
        input([event("burn")],5,100,null,0),
        resolver
    );

    assert.equal(r.status,"held");
    assert.equal(r.outcomes.length,0);
    assert.equal(r.score,null);
});

test("unknown bench before schedule holds",() => {
    const r = evaluate(
        input([],0,100,null,0),
        never
    );

    assert.equal(r.status,"held");
});

function split({state}) {
    const a = structuredClone(state);
    const b = structuredClone(state);

    damage(b.own,10);

    return {
        status:"evaluated",
        outcomes:[
            {
                state:a,
                probability:0.33,
                reason:"synthetic_cured"
            },
            {
                state:b,
                probability:0.67,
                reason:"synthetic_continued"
            }
        ]
    };
}

test("probability split",() => {
    const r = evaluate(
        input([event("shed_skin")]),
        split
    );

    assert.equal(r.outcomes.length,2);
    assert.ok(Math.abs(r.probabilitySum-1)<1e-9);
    assert.ok(Math.abs(r.expectedOwnHP-93.3)<1e-9);
});

test("multiply independent branches",() => {
    const r = evaluate(
        input([
            event("split1"),
            event("split2")
        ]),
        split
    );

    assert.equal(r.outcomes.length,4);

    assert.ok(
        Math.abs(
            r.outcomes[3].probability-0.67*0.67
        )<1e-9
    );
});

test("terminal probability branch preserved",() => {
    const r = evaluate(
        input([
            event("split"),
            event("enemy_damage","enemy")
        ],5,100),
        args => args.event.id === "split"
            ? split(args)
            : resolver(args)
    );

    assert.ok(Math.abs(r.lossChance-0.67)<1e-9);
    assert.ok(Math.abs(r.ongoingChance-0.33)<1e-9);

    assert.ok(
        Math.abs(r.expectedEnemyHP-96.7)<1e-9
    );
});

test("unsupported event holds",() => {
    const r = evaluate(
        input([event("unknown")]),
        () => ({status:"unsupported"})
    );

    assert.equal(r.status,"held");
    assert.equal(r.residualScheduleCalculated,false);
});

test("branch budget holds",() => {
    const r = evaluate({
        ...input([event("split")]),
        maxBranches:1
    },split);

    assert.equal(r.reason,"branch_budget_exceeded");
});

test("invalid probability rejected",() => {
    assert.throws(() => evaluate(
        input([event("bad")]),
        ({state}) => ({
            status:"evaluated",
            outcomes:[{
                state,
                probability:0.9,
                reason:"bad"
            }]
        })
    ),/probability mismatch/);
});

test("invalid HP rejected",() => {
    assert.throws(() => evaluate(
        input([event("bad")]),
        ({state}) => {
            state.own.currentHP = -1;
            return resolved(state);
        }
    ),/Invalid HP/);
});

test("maxHP change rejected",() => {
    assert.throws(() => evaluate(
        input([event("bad")]),
        ({state}) => {
            state.own.maxHP++;
            return resolved(state);
        }
    ),/maxHP change/);
});

test("revival rejected",() => {
    assert.throws(() => evaluate(
        input([
            event("bad",null,8,0,"atomic")
        ],0,100,1,0),
        ({state}) => {
            state.own.currentHP = 1;
            return resolved(state);
        }
    ),/revived/);
});

test("unordered schedule rejected",() => {
    assert.throws(() => evaluate(
        input([
            event("late","own",10,6),
            event("early","own",8,0)
        ]),
        resolver
    ),/not ordered/);
});

test("duplicate event rejected",() => {
    assert.throws(() => evaluate(
        input([
            event("same"),
            event("same")
        ]),
        resolver
    ),/event id/);
});

test("invalid bench rejected",() => {
    assert.throws(() => evaluate(
        input([],100,100,3,0),
        never
    ),/Invalid bench/);
});

test("input remains immutable",() => {
    const data = input([
        event("split"),
        event("damage","enemy")
    ]);

    const before = structuredClone(data);

    evaluate(data,split);

    assert.deepEqual(data,before);
});

test("atomic coupled damage and healing",() => {
    const r = evaluate(
        input([
            event("seed",null,10,5,"atomic")
        ],5,30),
        ({state}) => {
            const actual = Math.min(
                state.own.currentHP,19
            );

            damage(state.own,actual);
            state.enemy.currentHP += actual;

            return resolved(state,"synthetic_seed");
        }
    );

    assert.equal(r.lossChance,1);
    assert.equal(r.expectedEnemyHP,35);
});

test("diagnostic authorization boundaries",() => {
    const r = evaluate(input(),never);

    assert.equal(r.diagnosticOnly,true);
    assert.equal(r.executionAuthorized,false);
    assert.equal(r.formalEvidenceAuthorized,false);
    assert.equal(r.productionSelectionAuthorized,false);
    assert.equal(r.turnOutcomeCalculated,false);
    assert.equal(r.battleResultCalculated,false);
    assert.equal(r.residualCalculated,false);
});

const deterministicInput = input([
    event("split1"),
    event("split2")
]);

const baseline = evaluate(
    deterministicInput,split
);

for (let i = 0; i < 300; i++) {
    assert.deepEqual(
        evaluate(deterministicInput,split),
        baseline
    );
}

assert.equal(passed,28);

console.log("\n=== SCHEDULER TEST SUMMARY ===");
console.log("Core tests:",passed+"/28 PASS");
console.log("Deterministic checks: 300/300 PASS");
console.log("SCHEDULER TEST: COMPLETE");
