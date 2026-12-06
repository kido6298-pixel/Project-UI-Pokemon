"use strict";

const assert = require("node:assert/strict");

const {
    predictStatusResidual
} = require("../src/status_residual");

const {
    predictEndTurnV06
} = require("../src/end_turn_v06");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

const {
    createStatusResidualEvents,
    resolveStatusResidualEvent
} = require("../src/gen4_residual_status_event");

function pokemon(options = {}) {
    return {
        species:"Blastoise",
        currentHP:100,
        maxHP:154,
        status:"",
        ability:"torrent",
        item:"",
        toxicCounter:0,
        ...options
    };
}

function evaluate(
    own = {},
    enemy = {},
    options = {}
) {
    return evaluateResidualSchedule({
        own:pokemon(own),
        enemy:pokemon(enemy),
        field:{weather:"none"},
        ownBench:options.ownBench ?? 0,
        enemyBench:options.enemyBench ?? 0,
        schedule:createStatusResidualEvents(
            options.order ?? ["own","enemy"]
        )
    },resolveStatusResidualEvent);
}

let passed = 0;

function test(name,fn) {
    fn();
    passed++;
    console.log("PASS:",name);
}

function evaluated(result) {
    assert.equal(result.status,"evaluated");
    assert.equal(result.probabilitySum,1);
    return result.outcomes[0];
}

test("no status damage",() => {
    const r = evaluate();
    evaluated(r);
    assert.equal(r.expectedOwnHP,100);
});

test("burn",() => {
    const r = evaluate({status:"brn"});
    evaluated(r);
    assert.equal(r.expectedOwnHP,81);
});

test("ordinary poison",() => {
    const r = evaluate({status:"psn"});
    evaluated(r);
    assert.equal(r.expectedOwnHP,81);
});

test("toxic first turn",() => {
    const r = evaluate({
        currentHP:154,
        status:"tox"
    });

    const o = evaluated(r);

    assert.equal(r.expectedOwnHP,145);
    assert.equal(o.state.own.toxicCounter,1);
});

test("toxic reference rounding",() => {
    const r = evaluate({
        currentHP:154,
        status:"tox",
        toxicCounter:2
    });

    const o = evaluated(r);

    assert.equal(r.expectedOwnHP,127);
    assert.equal(o.state.own.toxicCounter,3);
});

test("toxic counter cap",() => {
    const r = evaluate({
        currentHP:154,
        status:"tox",
        toxicCounter:15
    });

    const o = evaluated(r);

    assert.equal(r.expectedOwnHP,19);
    assert.equal(o.state.own.toxicCounter,15);
});

test("heatproof burn",() => {
    const r = evaluate({
        species:"Bronzong",
        currentHP:142,
        maxHP:142,
        ability:"heatproof",
        status:"brn"
    });

    evaluated(r);
    assert.equal(r.expectedOwnHP,134);
});

test("magic guard burn",() => {
    const r = evaluate({
        ability:"magicguard",
        status:"brn"
    });

    evaluated(r);
    assert.equal(r.expectedOwnHP,100);
});

test("magic guard toxic counter",() => {
    const r = evaluate({
        ability:"magicguard",
        status:"tox",
        toxicCounter:2
    });

    const o = evaluated(r);

    assert.equal(r.expectedOwnHP,100);
    assert.equal(o.state.own.toxicCounter,3);
});

test("poison heal toxic",() => {
    const r = evaluate({
        species:"Breloom",
        currentHP:60,
        maxHP:135,
        ability:"poisonheal",
        status:"tox",
        toxicCounter:4
    });

    const o = evaluated(r);

    assert.equal(r.expectedOwnHP,76);
    assert.equal(o.state.own.toxicCounter,5);
});

test("poison heal ordinary poison",() => {
    const r = evaluate({
        ability:"poisonheal",
        status:"psn"
    });

    evaluated(r);
    assert.equal(r.expectedOwnHP,119);
});

test("poison heal capped at max HP",() => {
    const r = evaluate({
        currentHP:150,
        ability:"poisonheal",
        status:"psn"
    });

    evaluated(r);
    assert.equal(r.expectedOwnHP,154);
});

test("paralysis sleep freeze have no HP residual",() => {
    for (const status of ["par","slp","frz"]) {
        const r = evaluate({status});
        evaluated(r);
        assert.equal(r.expectedOwnHP,100);
    }
});

test("own first double burn terminal",() => {
    const r = evaluate(
        {currentHP:5,status:"brn"},
        {currentHP:5,status:"brn"}
    );

    evaluated(r);

    assert.equal(r.lossChance,1);
    assert.equal(r.expectedOwnHP,0);
    assert.equal(r.expectedEnemyHP,5);
});

test("enemy first double burn terminal",() => {
    const r = evaluate(
        {currentHP:5,status:"brn"},
        {currentHP:5,status:"brn"},
        {order:["enemy","own"]}
    );

    evaluated(r);

    assert.equal(r.winChance,1);
    assert.equal(r.expectedOwnHP,5);
    assert.equal(r.expectedEnemyHP,0);
});

test("double burn with reserves",() => {
    const r = evaluate(
        {currentHP:5,status:"brn"},
        {currentHP:5,status:"brn"},
        {ownBench:1,enemyBench:1}
    );

    const o = evaluated(r);

    assert.equal(r.ongoingChance,1);

    assert.deepEqual(
        o.replacementRequired,
        {own:true,enemy:true}
    );
});

test("fainted active does not receive damage",() => {
    const r = evaluate(
        {currentHP:0,status:"brn"},
        {},
        {ownBench:1}
    );

    const o = evaluated(r);

    assert.equal(r.expectedOwnHP,0);

    assert.equal(
        o.events[0].reason,
        "target_already_fainted"
    );
});

test("missing effective ability holds",() => {
    const r = evaluate({
        ability:"",
        status:"brn"
    });

    assert.equal(r.status,"held");
});

test("unknown toxic counter holds",() => {
    const r = evaluate({
        status:"tox",
        toxicCounter:undefined
    });

    assert.equal(r.status,"held");
});

test("invalid toxic counter rejected",() => {
    assert.throws(() => evaluate({
        status:"tox",
        toxicCounter:16
    }),/Invalid toxic counter/);
});

test("unsupported status holds",() => {
    const r = evaluate({status:"unknown"});
    assert.equal(r.status,"held");
});

test("ability conflict holds",() => {
    const r = evaluate({
        status:"brn",
        config:{ability:"magicguard"}
    });

    assert.equal(r.status,"held");
});

test("ability suppression holds",() => {
    const r = evaluate({
        status:"brn",
        abilitySuppressed:true
    });

    assert.equal(r.status,"held");
});

test("invalid event order rejected",() => {
    assert.throws(
        () => createStatusResidualEvents(
            ["own","own"]
        ),
        /Invalid status residual order/
    );
});

test("config HP synchronization",() => {
    const r = evaluate({
        status:"brn",
        config:{
            ability:"torrent",
            curHP:100
        }
    });

    const o = evaluated(r);

    assert.equal(o.state.own.config.curHP,81);
});

test("input immutability",() => {
    const input = {
        event:createStatusResidualEvents(
            ["own","enemy"]
        )[0],
        state:{
            own:pokemon({status:"brn"}),
            enemy:pokemon(),
            field:{weather:"none"}
        }
    };

    const before = structuredClone(input);

    resolveStatusResidualEvent(input);

    assert.deepEqual(input,before);
});

test("diagnostic authorization boundaries",() => {
    const r = evaluate({status:"brn"});

    evaluated(r);

    assert.equal(r.diagnosticOnly,true);
    assert.equal(r.executionAuthorized,false);
    assert.equal(r.formalEvidenceAuthorized,false);
    assert.equal(r.productionSelectionAuthorized,false);
    assert.equal(r.battleResultCalculated,false);
    assert.equal(r.residualCalculated,false);
});

assert.equal(passed,27);

console.log("\n=== EXISTING HELPER COMPARISON ===");

let helperChecks = 0;
let toxicChecks = 0;

for (const maxHP of [
    100,120,131,135,142,154,155,170,714
]) {
    for (const ability of [
        "torrent",
        "heatproof",
        "magicguard",
        "poisonheal"
    ]) {
        for (const status of ["brn","psn","tox"]) {
            for (const currentHP of [
                1,
                Math.floor(maxHP/2),
                maxHP
            ]) {
                for (const toxicCounter of (
                    status === "tox"
                        ? [0,1,2,7,14,15]
                        : [0]
                )) {
                    const p = pokemon({
                        maxHP,
                        currentHP,
                        ability,
                        status,
                        toxicCounter
                    });

                    const result = evaluate(p);
                    const outcome = evaluated(result);

                    const existing =
                        predictStatusResidual(p);

                    assert.equal(
                        outcome.state.own.toxicCounter,
                        existing.toxicCounter
                    );

                    if (
                        status === "tox" &&
                        ![
                            "magicguard",
                            "poisonheal"
                        ].includes(ability)
                    ) {
                        const reference =
                            predictEndTurnV06(p);

                        assert.equal(
                            result.expectedOwnHP,
                            reference.outcomes[0]
                                .state.currentHP
                        );

                        toxicChecks++;
                    }
                    else {
                        assert.equal(
                            result.expectedOwnHP,
                            existing.afterHP
                        );

                        helperChecks++;
                    }
                }
            }
        }
    }
}

console.log(
    "Existing helper comparisons:",
    helperChecks + "/" + helperChecks + " PASS"
);

console.log(
    "Existing Gen4 toxic rounding comparisons:",
    toxicChecks + "/" + toxicChecks + " PASS"
);

const baseline = evaluate({
    status:"tox",
    toxicCounter:2
});

for (let i = 0; i < 300; i++) {
    assert.deepEqual(
        evaluate({
            status:"tox",
            toxicCounter:2
        }),
        baseline
    );
}

console.log("\n=== STATUS EVENT SUMMARY ===");
console.log("Core tests: 27/27 PASS");
console.log("Deterministic checks: 300/300 PASS");
console.log("STATUS EVENT ADAPTER: COMPLETE");
