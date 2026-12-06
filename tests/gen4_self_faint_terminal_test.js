"use strict";

const assert = require("node:assert/strict");

const {
    resolveTerminalAfterExchange,
    evaluateExchangeTerminal
} = require("../src/gen4_self_faint_terminal");

const {
    evaluateConditionalAttackExchange
} = require("../src/gen4_self_faint_attack_turn");

let passed = 0;

function test(name,fn) {
    fn();
    passed++;
    console.log("PASS " + name);
}

function terminal(overrides = {}) {
    return resolveTerminalAfterExchange({
        ownHP:0,
        enemyHP:0,
        ownBench:0,
        enemyBench:0,
        rule:"showdown_gen4",
        ...overrides
    });
}

function exchange(outcomes) {
    return {
        status:"evaluated",
        attackExchangeCalculated:true,
        diagnosticOnly:true,
        executionAuthorized:false,
        formalEvidenceAuthorized:false,
        productionSelectionAuthorized:false,
        outcomes
    };
}

function evaluate(outcomes,overrides = {}) {
    return evaluateExchangeTerminal({
        exchange:exchange(outcomes),
        ownBench:0,
        enemyBench:0,
        rule:"showdown_gen4",
        ...overrides
    });
}

const matrix = [
    ["draw","loss","loss"],
    ["win","ongoing","ongoing"],
    ["win","ongoing","ongoing"]
];

for (let a=0;a<=2;a++) {
    for (let b=0;b<=2;b++) {
        test(`Double faint matrix ${a}/${b}`,()=>{
            const r = terminal({
                ownBench:a,
                enemyBench:b
            });

            assert.equal(
                r.classification,
                matrix[a][b]
            );

            assert.equal(r.ownRemaining,a);
            assert.equal(r.enemyRemaining,b);

            assert.equal(
                r.residualRequired,
                a>0 && b>0
            );

            assert.equal(
                r.ownReplacementRequired,
                a>0 && b>0
            );

            assert.equal(
                r.enemyReplacementRequired,
                a>0 && b>0
            );
        });
    }
}

test("Own final faint",()=>{
    const r = terminal({enemyHP:50});

    assert.equal(r.classification,"loss");
    assert.equal(r.residualRequired,false);
    assert.equal(r.enemyHP,50);
});

test("Enemy final faint",()=>{
    const r = terminal({ownHP:50});

    assert.equal(r.classification,"win");
    assert.equal(r.residualRequired,false);
});

test("Own replacement pending",()=>{
    const r = terminal({
        ownBench:1,
        enemyHP:50
    });

    assert.equal(r.classification,"ongoing");
    assert.equal(r.ownReplacementRequired,true);
    assert.equal(r.enemyReplacementRequired,false);
    assert.equal(r.residualRequired,true);
    assert.equal(r.replacementExecuted,false);

    assert.equal(
        r.replacementTiming,
        "after_residual_and_terminal_recheck"
    );
});

test("Enemy replacement pending",()=>{
    const r = terminal({
        ownHP:50,
        enemyBench:1
    });

    assert.equal(r.ownReplacementRequired,false);
    assert.equal(r.enemyReplacementRequired,true);
});

test("Both active Pokemon survive",()=>{
    const r = terminal({
        ownHP:100,
        enemyHP:80
    });

    assert.equal(r.classification,"ongoing");
    assert.equal(r.ownRemaining,1);
    assert.equal(r.enemyRemaining,1);
    assert.equal(r.ownReplacementRequired,false);
    assert.equal(r.enemyReplacementRequired,false);
});

test("No replacement after battle ends",()=>{
    const r = terminal({ownBench:2});

    assert.equal(r.classification,"win");
    assert.equal(r.ownReplacementRequired,false);
    assert.equal(r.enemyReplacementRequired,false);
});

test("Unknown own reserve count",()=>{
    const r = terminal({ownBench:null});

    assert.equal(r.status,"held");
    assert.equal(r.classification,"unknown");
    assert.equal(r.residualRequired,null);
});

test("Unknown enemy reserve count",()=>{
    assert.equal(
        terminal({enemyBench:null}).status,
        "held"
    );
});

test("Unverified Battle Revolution double final",()=>{
    const r = terminal({
        rule:"battle_revolution_unverified"
    });

    assert.equal(r.status,"held");
    assert.equal(r.ownRemaining,0);
    assert.equal(r.enemyRemaining,0);
    assert.equal(r.battleResultCalculated,false);
});

test("Provisional non-double-final result",()=>{
    const r = terminal({
        ownBench:1,
        rule:"battle_revolution_unverified"
    });

    assert.equal(r.classification,"win");
    assert.equal(r.battleResultCalculated,false);

    assert.equal(
        r.ruleVerification,
        "provisional_non_double_final"
    );
});

test("Invalid reserve counts rejected",()=>{
    for (const n of [-1,3,1.5,"1",undefined]) {
        assert.throws(()=>terminal({ownBench:n}));
        assert.throws(()=>terminal({enemyBench:n}));
    }
});

test("Invalid HP rejected",()=>{
    for (const hp of [-1,715,1.5,NaN,"1"]) {
        assert.throws(()=>terminal({ownHP:hp}));
        assert.throws(()=>terminal({enemyHP:hp}));
    }
});

test("Explicit rule required",()=>{
    for (const rule of [null,"unknown",undefined]) {
        assert.throws(()=>terminal({rule}));
    }
});

test("Unsupported terminal field rejected",()=>{
    assert.throws(()=>terminal({weather:"Sand"}));
});

test("Probability aggregation",()=>{
    const r = evaluate([
        {ownHP:10,enemyHP:0,probability:0.2},
        {ownHP:0,enemyHP:10,probability:0.3},
        {ownHP:0,enemyHP:0,probability:0.1},
        {ownHP:10,enemyHP:10,probability:0.4}
    ]);

    assert.equal(r.status,"evaluated");
    assert.equal(r.probabilities.win,0.2);
    assert.equal(r.probabilities.loss,0.3);
    assert.equal(r.probabilities.draw,0.1);
    assert.equal(r.probabilities.ongoing,0.4);
    assert.equal(r.probabilities.unknown,0);
    assert.equal(r.battleResultCalculated,false);
});

test("Unknown probability preserved",()=>{
    const r = evaluate([
        {ownHP:10,enemyHP:0,probability:0.75},
        {ownHP:0,enemyHP:0,probability:0.25}
    ],{
        rule:"battle_revolution_unverified"
    });

    assert.equal(r.status,"held");
    assert.equal(r.probabilities.win,0.75);
    assert.equal(r.probabilities.unknown,0.25);
    assert.equal(r.probabilities.draw,0);
    assert.equal(r.score,null);
});

test("Unresolved exchange propagated",()=>{
    const r = evaluate([],{
        exchange:{status:"held"}
    });

    assert.equal(r.status,"held");
    assert.equal(r.probabilities,null);
});

test("Invalid probabilities rejected",()=>{
    for (const probability of [
        -1,0,1.1,NaN,Infinity,0.5
    ]) {
        assert.throws(()=>evaluate([
            {ownHP:0,enemyHP:0,probability}
        ]));
    }
});

test("Authorization guard",()=>{
    const e = exchange([
        {ownHP:0,enemyHP:0,probability:1}
    ]);

    e.productionSelectionAuthorized = true;

    assert.throws(()=>evaluate([],{
        exchange:e
    }));
});

test("Input immutability and branch preservation",()=>{
    const e = exchange([
        {
            ownHP:0,
            enemyHP:1,
            probability:1,
            enemyItem:"",
            faintOrder:["own"],
            consumedItems:["enemy"]
        }
    ]);

    const before = structuredClone(e);

    const r = evaluate([],{
        exchange:e,
        ownBench:1
    });

    assert.deepEqual(e,before);

    assert.deepEqual(
        r.outcomes[0].faintOrder,
        ["own"]
    );

    assert.deepEqual(
        r.outcomes[0].consumedItems,
        ["enemy"]
    );

    assert.equal(r.outcomes[0].enemyItem,"");

    r.outcomes[0].faintOrder.push("enemy");

    assert.deepEqual(e,before);
});

test("Existing B-3 exchange core integration",()=>{
    const own = {
        species:"Metagross",
        config:{curHP:100,item:""}
    };

    const enemy = {
        species:"Golem",
        config:{curHP:100,item:""}
    };

    const e = evaluateConditionalAttackExchange({
        own,
        enemy,
        ownMove:"Explosion",
        enemyMove:"Earthquake",
        firstChance:1
    },()=>{
        return {
            status:"evaluated",
            outcomes:[{
                ownHP:0,
                enemyHP:0,
                probability:1,
                reason:"hit",
                faintOrder:["own","enemy"],
                consumedEnemyItem:null
            }]
        };
    });

    assert.equal(e.status,"evaluated");

    const r = evaluate([],{
        exchange:e,
        ownBench:1,
        enemyBench:0
    });

    assert.equal(r.status,"evaluated");
    assert.equal(r.probabilities.win,1);
    assert.equal(r.battleResultCalculated,true);
});

test("Diagnostic safety flags",()=>{
    const r = evaluate([
        {ownHP:0,enemyHP:0,probability:1}
    ]);

    assert.equal(r.diagnosticOnly,true);
    assert.equal(r.executionAuthorized,false);
    assert.equal(r.formalEvidenceAuthorized,false);
    assert.equal(r.productionSelectionAuthorized,false);
    assert.equal(r.residualCalculated,false);
    assert.equal(r.turnOutcomeCalculated,false);
    assert.equal(r.replacementExecuted,false);
    assert.equal(r.score,null);
});

test("Deterministic repetitions",()=>{
    const outcomes = [
        {ownHP:0,enemyHP:0,probability:0.25},
        {ownHP:0,enemyHP:1,probability:0.75}
    ];

    const expected = evaluate(outcomes,{
        ownBench:1
    });

    for (let i=0;i<1000;i++) {
        assert.deepEqual(
            evaluate(outcomes,{ownBench:1}),
            expected
        );
    }

    console.log(
        "Deterministic repetitions: 1000/1000 PASS"
    );
});

console.log("\n=== TERMINAL TEST SUMMARY ===");
console.log("Terminal tests: " + passed + "/32 PASS");

assert.equal(passed,32);

console.log("SELF FAINT TERMINAL: PASS");
