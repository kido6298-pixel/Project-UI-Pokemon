'use strict';

const assert=require('node:assert/strict');

const {
    AdaptiveItemBelief
}=require('../src/gen4_adaptive_item_belief');

const {
    EnemyBelief
}=require('../src/enemy_belief');

let checks=0;

function check(name,fn){
    fn();
    checks++;
    console.log(name+': PASS');
}

function fixture({
    species='Bronzong',
    item=null,
    maxCandidates=20000,
    maxStage=2
}={}){
    const belief=new AdaptiveItemBelief({
        maxCandidates,
        maxStage
    });

    belief.update('enemy',{
        species,
        level:50,
        hp:{percent:100},
        item,
        ability:null,
        status:'',
        boosts:{},
        moves:[]
    });

    return belief;
}

function add(
    belief,
    type='damage',
    mechanics='gen4-historical',
    eventId='history1'
){
    return belief.addEvidence(
        'enemy',
        type,
        {
            mechanics,
            enemyMove:'Flamethrower',
            ownMove:'Body Slam',
            observedDamage:50,
            before:100,
            after:75,
            completeContext:true,
            candidateCoverageConfirmed:false
        },
        eventId
    );
}

function forceStage(belief,stage){
    // Test-only stage control.
    belief.records.get('enemy')
        .itemExplorationStage=stage;

    return belief.update('enemy',{});
}

function blocked(result){
    const info=result.itemExploration;

    assert.equal(info.budgetExceeded,true);
    assert.equal(info.formalEvaluationBlocked,true);
    assert.equal(info.formalCandidateCount,0);
    assert.equal(info.diagnosticOnly,true);

    assert.equal(
        info.fallbackCandidateCount,
        result.builds.length
    );

    assert.equal(result.contradictions,0);

    assert.equal(
        result.deferredCount,
        result.evidenceCount
    );

    assert.ok(
        result.deferredDetails.every(
            d=>d.reason==='item-candidate-limit'
        )
    );
}

function withProbe(fn){
    const original=
        EnemyBelief.prototype.evaluateEvidence;

    let calls=0;

    EnemyBelief.prototype.evaluateEvidence=
        function(evidence,builds){
            calls++;

            return {
                deferred:true,
                contradiction:false,
                reason:'budget-test-probe',
                unresolvedCount:builds.length,
                builds
            };
        };

    try{
        fn(()=>calls);
    }finally{
        EnemyBelief.prototype.evaluateEvidence=
            original;
    }
}

check('C1: Base candidate budget exceeded',()=>{
    const belief=fixture({
        maxCandidates:1
    });

    const result=belief.get('enemy');

    blocked(result);

    assert.equal(
        result.itemExploration.baseBudgetExceeded,
        true
    );

    assert.equal(result.builds.length,26);
    assert.equal(
        result.itemExploration.attempts.length,
        0
    );
});

check('C2: Stage 0 budget exceeded',()=>{
    const belief=fixture({
        maxCandidates:100
    });

    const result=belief.get('enemy');

    blocked(result);

    assert.equal(
        result.itemExploration.baseBudgetExceeded,
        false
    );

    assert.equal(
        result.itemExploration.attempts[0].ready,
        false
    );
});

check('C3: Exact Stage 0 budget accepted',()=>{
    const belief=fixture({
        maxCandidates:234
    });

    const result=belief.get('enemy');
    const info=result.itemExploration;

    assert.equal(info.budgetExceeded,false);
    assert.equal(info.formalEvaluationBlocked,false);
    assert.equal(info.formalCandidateCount,234);
    assert.equal(info.fallbackCandidateCount,0);
});

check('C4: Stage 1 budget exceeded',()=>{
    const belief=fixture({
        maxCandidates:300
    });

    blocked(forceStage(belief,1));
});

check('C5: Stage 2 budget exceeded',()=>{
    const belief=fixture({
        maxCandidates:1000
    });

    blocked(forceStage(belief,2));
});

check('C6: Exact Stage 2 budget accepted',()=>{
    const belief=fixture({
        maxCandidates:5486
    });

    const result=forceStage(belief,2);

    assert.equal(
        result.itemExploration.formalEvaluationBlocked,
        false
    );

    assert.equal(
        result.itemExploration.formalCandidateCount,
        5486
    );
});

check('C7: Received historical damage deferred',()=>{
    withProbe(calls=>{
        const belief=fixture({
            maxCandidates:1
        });

        assert.equal(add(belief),true);

        blocked(belief.get('enemy'));
        assert.equal(calls(),0);
    });
});

check('C8: Dealt historical damage deferred',()=>{
    withProbe(calls=>{
        const belief=fixture({
            maxCandidates:1
        });

        add(belief,'dealtDamage');

        blocked(belief.get('enemy'));
        assert.equal(calls(),0);
    });
});

check('C9: Observed damage cannot bypass budget',()=>{
    withProbe(calls=>{
        const belief=fixture({
            maxCandidates:100
        });

        add(
            belief,
            'damage',
            'gen4-observed'
        );

        blocked(belief.get('enemy'));
        assert.equal(calls(),0);
    });
});

check('C10: Multiple evidence records preserved',()=>{
    const belief=fixture({
        maxCandidates:1
    });

    add(belief,'damage','gen4-historical','e1');
    add(belief,'dealtDamage','gen4-historical','e2');

    const result=belief.get('enemy');

    blocked(result);

    assert.equal(result.evidenceCount,2);

    assert.deepEqual(
        result.deferredDetails.map(d=>d.eventId),
        ['e1','e2']
    );
});

check('C11: Duplicate evidence remains rejected',()=>{
    const belief=fixture({
        maxCandidates:1
    });

    assert.equal(add(belief),true);
    assert.equal(add(belief),false);

    assert.equal(
        belief.get('enemy').evidenceCount,
        1
    );
});

check('C12: Fallback probabilities remain unchanged',()=>{
    const belief=fixture({
        maxCandidates:1
    });

    const before=belief.get('enemy').builds;

    add(belief);

    assert.deepEqual(
        belief.get('enemy').builds,
        before
    );
});

check('C13: Budget fallback remains normalized',()=>{
    const belief=fixture({
        maxCandidates:1
    });

    const total=belief.get('enemy').builds.reduce(
        (sum,b)=>sum+b.probability,0
    );

    assert.ok(Math.abs(total-1)<1e-9);
});

check('C14: Budget failure is deterministic',()=>{
    const belief=fixture({
        maxCandidates:1
    });

    add(belief);

    const first=belief.update('enemy',{});
    const second=belief.update('enemy',{});

    assert.deepEqual(first,second);
});

check('C15: Normal historical coverage guard preserved',()=>{
    const belief=fixture();

    add(belief);

    const result=belief.get('enemy');

    assert.equal(
        result.itemExploration.formalEvaluationBlocked,
        false
    );

    assert.equal(result.deferredCount,1);

    assert.equal(
        result.deferredDetails[0].reason,
        'candidate-coverage-unconfirmed'
    );
});

check('C16: Invalid candidate budgets rejected',()=>{
    for(const value of [
        0,-1,1.5,NaN,Infinity
    ]){
        assert.throws(
            ()=>new AdaptiveItemBelief({
                maxCandidates:value
            }),
            /Invalid candidate budget/
        );
    }
});

check('C17: Known item cannot bypass base budget',()=>{
    const belief=fixture({
        species:'Infernape',
        item:'Life Orb',
        maxCandidates:1
    });

    blocked(belief.get('enemy'));

    add(belief);

    blocked(belief.get('enemy'));
});

check('C18: Returned budget metadata isolated',()=>{
    const belief=fixture({
        maxCandidates:1
    });

    const result=belief.get('enemy');

    result.itemExploration.formalCandidateCount=999;

    assert.equal(
        belief.get('enemy')
            .itemExploration.formalCandidateCount,
        0
    );
});

assert.equal(checks,18);

console.log('Candidate budget checks:',checks);
console.log('ADAPTIVE CANDIDATE BUDGET: PASS');
