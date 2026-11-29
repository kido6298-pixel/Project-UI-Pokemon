'use strict';

const assert=require('node:assert/strict');

const {
    compareDistributions,
    evaluateStrategyPosterior
}=require('../src/gen4_strategy_posterior_guard');

const {
    EnemyBelief
}=require('../src/enemy_belief');

const {
    AdaptiveItemBelief
}=require('../src/gen4_adaptive_item_belief');

const {
    estimateEnemyBuilds
}=require('../src/enemy_builds');

const {
    getCandidateId
}=require('../src/enemy_candidate_identity');

const {
    LiveEnemyInference
}=require('../src/live_enemy_inference');

let checks=0;

function check(name,fn){
    fn();
    checks++;
    console.log(name+': PASS');
}

const observed={
    species:'Infernape',
    level:50,
    ability:'Blaze',
    item:'Life Orb',
    hp:{percent:100},
    status:'',
    boosts:{},
    moves:['Flamethrower']
};

const source=estimateEnemyBuilds(observed)
    .slice(0,2)
    .map(build=>({
        ...build,
        candidateId:getCandidateId(build)
    }));

assert.equal(source.length,2);

function makeBuilds(a,b){
    return [
        {...structuredClone(source[0]),probability:a},
        {...structuredClone(source[1]),probability:b}
    ];
}

const prior=makeBuilds(0.5,0.5);
const posterior=makeBuilds(0.8,0.2);

const budget={
    limit:20000,
    used:2,
    remaining:19998,
    deferredCount:0
};

const valid={
    observed:structuredClone(observed),
    builds:posterior,
    evidenceCount:1,
    deferredCount:0,
    contradictions:0,
    deferredDetails:[],
    contradictionDetails:[],
    historicalReplayBudget:budget
};

const itemMetadata={
    diagnosticOnly:false,
    formalEvaluationBlocked:false,
    budgetExceeded:false,
    baseBudgetExceeded:false,
    itemCoverageConfirmed:true,
    historyUnsafe:false,
    unresolved:false,
    maxCandidates:20000,
    candidateCount:2,
    formalCandidateCount:2,
    fallbackCandidateCount:0
};

function evaluate(belief=valid,priorBuilds=prior){
    const result=evaluateStrategyPosterior({
        belief,priorBuilds
    });

    assert.equal(result.execution_authorized,false);
    assert.equal(result.ready_for_execution,false);

    return result;
}

function blocked(belief,reason,priorBuilds=prior){
    const result=evaluate(belief,priorBuilds);

    assert.equal(result.eligible,false);

    assert.ok(
        result.reasons.includes(reason),
        JSON.stringify(result)
    );
}

console.log('\n=== DISTRIBUTION COMPARISON ===');

check('Identical distribution',()=>{
    const result=compareDistributions(prior,prior);
    assert.equal(result.comparable,true);
    assert.equal(result.distance,0);
});

check('Changed distribution',()=>{
    const result=compareDistributions(prior,posterior);
    assert.equal(result.comparable,true);
    assert.ok(Math.abs(result.distance-0.3)<1e-9);
});

check('Candidate order independence',()=>{
    assert.deepEqual(
        compareDistributions(prior,posterior),
        compareDistributions(
            [...prior].reverse(),
            [...posterior].reverse()
        )
    );
});

check('Candidate identity mismatch',()=>{
    const changed=structuredClone(posterior);
    changed[0].candidateId='different';

    assert.equal(
        compareDistributions(prior,changed).reason,
        'candidate-set-mismatch'
    );
});

check('Duplicate candidate identity',()=>{
    const changed=structuredClone(posterior);
    changed[1].candidateId=changed[0].candidateId;

    assert.equal(
        compareDistributions(prior,changed).comparable,
        false
    );
});

check('Invalid probability sum',()=>{
    assert.equal(
        compareDistributions(
            prior,makeBuilds(0.8,0.3)
        ).comparable,false
    );
});

check('Negative probability',()=>{
    assert.equal(
        compareDistributions(
            prior,makeBuilds(-0.1,1.1)
        ).comparable,false
    );
});

check('Non-finite probability',()=>{
    assert.equal(
        compareDistributions(
            prior,makeBuilds(NaN,0.5)
        ).comparable,false
    );
});

check('Zero probability supported',()=>{
    const result=compareDistributions(
        prior,makeBuilds(1,0)
    );

    assert.equal(result.comparable,true);
    assert.equal(result.distance,0.5);
});

console.log('\n=== STRATEGY ELIGIBILITY ===');

check('Valid changed posterior',()=>{
    assert.equal(evaluate().eligible,true);
});

check('Missing belief',()=>{
    blocked(null,'missing-belief');
});

check('No evidence',()=>{
    blocked({
        ...valid,evidenceCount:0
    },'no-applied-evidence');
});

check('All deferred',()=>{
    blocked({
        ...valid,
        deferredCount:1,
        deferredDetails:[{
            reason:'candidate-coverage-unconfirmed'
        }]
    },'no-applied-evidence');
});

check('All contradictory',()=>{
    blocked({
        ...valid,
        contradictions:1,
        contradictionDetails:[{}]
    },'no-applied-evidence');
});

check('Mixed contradiction blocked',()=>{
    blocked({
        ...valid,
        evidenceCount:2,
        contradictions:1,
        contradictionDetails:[{}]
    },'unresolved-contradiction');
});

check('Invalid evidence accounting',()=>{
    blocked({
        ...valid,deferredCount:2
    },'invalid-evidence-accounting');
});

check('Missing detail accounting',()=>{
    const input=structuredClone(valid);
    delete input.deferredDetails;

    blocked(input,'invalid-evidence-accounting');
});

check('Malformed deferred detail',()=>{
    blocked({
        ...valid,
        evidenceCount:2,
        deferredCount:1,
        deferredDetails:[null]
    },'invalid-deferred-detail');
});

check('No probability change',()=>{
    blocked({
        ...valid,builds:prior
    },'no-probability-change');
});

check('Numerical noise ignored',()=>{
    blocked({
        ...valid,
        builds:makeBuilds(
            0.5+1e-12,0.5-1e-12
        )
    },'no-probability-change');
});

check('Missing prior distribution',()=>{
    blocked(
        valid,
        'invalid-probability-distribution',
        null
    );
});

check('Missing replay budget',()=>{
    blocked({
        ...valid,historicalReplayBudget:null
    },'invalid-replay-budget');
});

check('Invalid replay budget',()=>{
    blocked({
        ...valid,
        historicalReplayBudget:{
            ...budget,remaining:0
        }
    },'invalid-replay-budget');
});

check('Replay budget deferral',()=>{
    blocked({
        ...valid,
        historicalReplayBudget:{
            ...budget,deferredCount:1
        }
    },'historical-replay-budget-deferred');
});

check('Exact budget use without deferral',()=>{
    assert.equal(evaluate({
        ...valid,
        historicalReplayBudget:{
            limit:2,
            used:2,
            remaining:0,
            deferredCount:0
        }
    }).eligible,true);
});

for(const reason of [
    'historical-candidate-baseline-missing',
    'historical-candidate-set-changed',
    'historical-state-transition-unresolved',
    'unresolved-historical-candidate',
    'item-candidate-limit',
    'damage-evaluation-limit',
    'historical-replay-budget-exhausted'
]){
    check('Historical guard: '+reason,()=>{
        blocked({
            ...valid,
            evidenceCount:2,
            deferredCount:1,
            deferredDetails:[{reason}]
        },'unresolved-historical-evidence');
    });
}

check('Ordinary deferred evidence is not applied',()=>{
    const result=evaluate({
        ...valid,
        evidenceCount:2,
        deferredCount:1,
        deferredDetails:[{
            reason:'candidate-coverage-unconfirmed'
        }]
    });

    assert.equal(result.eligible,true);
    assert.equal(result.appliedEvidenceCount,1);
});

console.log('\n=== ADAPTIVE ITEM GUARDS ===');

check('Valid formal adaptive metadata',()=>{
    assert.equal(evaluate({
        ...valid,itemExploration:itemMetadata
    }).eligible,true);
});

for(const [field,value,reason] of [
    ['diagnosticOnly',true,
        'diagnostic-only-candidates'],
    ['formalEvaluationBlocked',true,
        'formal-evaluation-blocked'],
    ['budgetExceeded',true,
        'candidate-budget-exceeded'],
    ['baseBudgetExceeded',true,
        'candidate-budget-exceeded'],
    ['itemCoverageConfirmed',false,
        'item-coverage-unconfirmed'],
    ['historyUnsafe',true,
        'historical-state-unsafe'],
    ['unresolved',true,
        'item-exploration-unresolved'],
    ['candidateCount',3,
        'invalid-candidate-accounting'],
    ['formalCandidateCount',0,
        'invalid-candidate-accounting'],
    ['fallbackCandidateCount',2,
        'invalid-candidate-accounting'],
    ['maxCandidates',1,
        'invalid-candidate-accounting']
]){
    check('Adaptive guard: '+field,()=>{
        blocked({
            ...valid,
            itemExploration:{
                ...itemMetadata,
                [field]:value
            }
        },reason);
    });
}

check('Incomplete adaptive metadata',()=>{
    blocked({
        ...valid,itemExploration:{}
    },'diagnostic-only-candidates');
});

check('Invalid adaptive metadata',()=>{
    blocked({
        ...valid,itemExploration:null
    },'invalid-item-exploration');
});

console.log('\n=== REAL BELIEF INTEGRATION ===');

check('Real prior cannot authorize posterior',()=>{
    const belief=new EnemyBelief();
    const result=belief.update('enemy',observed);

    blocked(
        result,
        'no-applied-evidence',
        result.builds
    );
});

check('Real unknown item remains diagnostic',()=>{
    const belief=new AdaptiveItemBelief();

    const result=belief.update('enemy',{
        ...observed,item:null
    });

    blocked(
        result,
        'diagnostic-only-candidates',
        result.builds
    );
});

check('Real candidate budget protection',()=>{
    const belief=new AdaptiveItemBelief({
        maxCandidates:1
    });

    const result=belief.update('enemy',observed);

    blocked(
        result,
        'formal-evaluation-blocked',
        result.builds
    );
});

check('Real live historical evidence is blocked',()=>{
    const live=new LiveEnemyInference('p1',{
        historicalTracking:true
    });

    const key='p2a: Infernape';

    live.process({
        type:'damage',
        id:'strategy-guard-1',
        move:'Flamethrower',
        damage:50,
        context:{
            enemyIdent:key,
            ownIdent:'p1a: Snorlax',
            own:{
                species:'Snorlax',
                level:50
            },
            enemy:structuredClone(observed),
            weather:'',
            field:{},
            sideConditions:{p1:{},p2:{}},
            historical:{
                sequence:10,
                snapshot:{
                    hp:{percent:100},
                    itemKnown:true,
                    item:'Life Orb',
                    abilityKnown:true,
                    ability:'Blaze',
                    status:'',
                    boosts:{},
                    volatileEffects:{}
                },
                itemContinuityConfirmed:false,
                abilityContinuityConfirmed:false
            }
        }
    });

    const result=live.belief.get(key);

    assert.equal(result.evidenceCount,1);
    assert.equal(result.deferredCount,1);
    assert.equal(result.historicalReplayBudget.used,0);

    blocked(
        result,
        'no-applied-evidence',
        result.builds
    );
});

console.log('\n=== SAFETY AND DETERMINISM ===');

check('Input immutability',()=>{
    const input={
        belief:structuredClone(valid),
        priorBuilds:structuredClone(prior)
    };

    const before=structuredClone(input);

    evaluateStrategyPosterior(input);

    assert.deepEqual(input,before);
});

check('Deterministic decision',()=>{
    assert.deepEqual(evaluate(),evaluate());
});

check('Execution remains unauthorized',()=>{
    const result=evaluate();

    assert.equal(result.eligible,true);
    assert.equal(result.execution_authorized,false);
    assert.equal(result.ready_for_execution,false);
});

console.log('\nGuard scenarios: '+checks+'/'+checks+' PASS');
console.log('GEN4 STRATEGY POSTERIOR GUARD: PASS');
