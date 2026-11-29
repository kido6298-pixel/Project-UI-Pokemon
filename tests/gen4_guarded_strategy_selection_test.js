'use strict';

const assert=require('node:assert/strict');

const {
    StrategicAgentDolphin
}=require('../src/agents/strategic_agent_dolphin');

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
    selectPosteriorBuilds
}=require('../src/posterior_build_selection');

const {
    refreshPosteriorBuilds
}=require('../src/posterior_build_state');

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

const base=estimateEnemyBuilds(observed)
    .map(b=>({
        ...b,
        candidateId:getCandidateId(b)
    }));

assert.ok(base.length>=6);

function makeDistribution(probabilities){

    return probabilities.map((probability,i)=>({
        ...structuredClone(base[i]),
        probability
    }));
}

const valid={
    observed:structuredClone(observed),
    priorBuilds:makeDistribution([0.5,0.5]),
    builds:makeDistribution([0.8,0.2]),
    evidenceCount:1,
    deferredCount:0,
    contradictions:0,
    deferredDetails:[],
    contradictionDetails:[],
    historicalReplayBudget:{
        limit:20000,
        used:2,
        remaining:19998,
        deferredCount:0
    }
};

const legacy=new StrategicAgentDolphin(
    'p1',()=>0.5
);

const guarded=new StrategicAgentDolphin(
    'p1',()=>0.5,{
        guardedPosterior:true
    }
);

function select(agent,belief,observation=observed){

    return agent.resolveStrategyBuilds(
        structuredClone(belief),
        structuredClone(observation)
    );
}

function reference(agent,builds,observation){

    return selectPosteriorBuilds(
        refreshPosteriorBuilds(
            builds,observation
        ),
        {
            limit:agent.buildLimit,
            targetCoverage:agent.targetCoverage
        }
    );
}

function reject(belief,reason,observation=observed){

    const result=select(
        guarded,belief,observation
    );

    assert.equal(result.hasPosterior,false);

    const decision=guarded.lastPosteriorDecision;

    assert.equal(decision.eligible,false);
    assert.equal(decision.posteriorUsed,false);

    assert.ok(
        decision.reasons.includes(reason),
        JSON.stringify(decision)
    );

    assert.equal(
        decision.execution_authorized,false
    );

    assert.equal(
        decision.ready_for_execution,false
    );

    assert.deepEqual(
        result.selection,
        reference(
            guarded,
            estimateEnemyBuilds(observation),
            observation
        )
    );
}

console.log('\n=== CONFIGURATION ===');

check('Default disabled',()=>{

    assert.equal(legacy.guardedPosterior,false);

    assert.equal(
        legacy.inference.historicalTracking,false
    );
});

check('Explicit opt-in',()=>{

    assert.equal(guarded.guardedPosterior,true);

    assert.equal(
        guarded.inference.historicalTracking,true
    );
});

check('Invalid option rejected',()=>{

    assert.throws(()=>new StrategicAgentDolphin(
        'p1',()=>0.5,{
            guardedPosterior:'true'
        }
    ));
});

check('Adaptive belief not automatically connected',()=>{

    assert.ok(
        guarded.inference.belief instanceof EnemyBelief
    );

    assert.ok(
        !(guarded.inference.belief instanceof AdaptiveItemBelief)
    );
});

console.log('\n=== LEGACY COMPATIBILITY ===');

check('Legacy posterior unchanged',()=>{

    const result=select(legacy,valid);

    assert.equal(result.hasPosterior,true);

    assert.deepEqual(
        result.selection,
        reference(legacy,valid.builds,observed)
    );
});

check('Legacy prior unchanged',()=>{

    const result=select(legacy,null);

    assert.equal(result.hasPosterior,false);

    assert.deepEqual(
        result.selection,
        reference(
            legacy,
            estimateEnemyBuilds(observed),
            observed
        )
    );
});

console.log('\n=== GUARDED SELECTION ===');

check('Valid posterior selected',()=>{

    const result=select(guarded,valid);

    assert.equal(result.hasPosterior,true);

    assert.equal(
        result.selection.targetReached,true
    );

    assert.equal(
        guarded.lastPosteriorDecision.posteriorUsed,true
    );

    assert.equal(
        guarded.lastPosteriorDecision.execution_authorized,
        false
    );

    assert.equal(
        guarded.lastPosteriorDecision.ready_for_execution,
        false
    );
});

check('Missing belief fallback',()=>{

    reject(null,'missing-belief');
});

check('Missing prior fallback',()=>{

    reject({
        ...valid,priorBuilds:null
    },'invalid-probability-distribution');
});

check('Unchanged distribution fallback',()=>{

    reject({
        ...valid,builds:valid.priorBuilds
    },'no-probability-change');
});

check('Deferred evidence fallback',()=>{

    reject({
        ...valid,
        deferredCount:1,
        deferredDetails:[{
            reason:'candidate-coverage-unconfirmed'
        }]
    },'no-applied-evidence');
});

check('Contradiction fallback',()=>{

    reject({
        ...valid,
        contradictions:1,
        contradictionDetails:[{}]
    },'unresolved-contradiction');
});

check('Replay budget fallback',()=>{

    reject({
        ...valid,
        evidenceCount:2,
        deferredCount:1,
        deferredDetails:[{
            reason:'damage-evaluation-limit'
        }],
        historicalReplayBudget:{
            limit:2,
            used:2,
            remaining:0,
            deferredCount:1
        }
    },'historical-replay-budget-deferred');
});

check('Diagnostic-only fallback',()=>{

    reject({
        ...valid,
        itemExploration:{
            diagnosticOnly:true
        }
    },'diagnostic-only-candidates');
});

check('Candidate identity fallback',()=>{

    const changed=structuredClone(valid);

    changed.builds[0].candidateId='different';

    reject(changed,'candidate-set-mismatch');
});

console.log('\n=== OBSERVATION SAFETY ===');

check('Item transition fallback',()=>{

    reject(
        valid,
        'observation-mismatch:item',
        {...observed,item:''}
    );
});

check('Ability transition fallback',()=>{

    reject(
        valid,
        'observation-mismatch:ability',
        {...observed,ability:null}
    );
});

check('Species mismatch fallback',()=>{

    reject({
        ...valid,
        observed:{
            ...observed,
            species:'Garchomp'
        }
    },'observation-mismatch:species');
});

check('New move fallback',()=>{

    reject(
        valid,
        'observation-mismatch:moves',
        {
            ...observed,
            moves:['Flamethrower','Close Combat']
        }
    );
});

check('Current HP refresh supported',()=>{

    const result=select(
        guarded,
        valid,
        {
            ...observed,
            hp:{percent:50}
        }
    );

    assert.equal(result.hasPosterior,true);

    assert.ok(
        result.selection.builds.every(
            b=>b.config.curHP<b.maxHP
        )
    );
});

console.log('\n=== SELECTION COVERAGE ===');

check('Insufficient coverage fallback',()=>{

    guarded.buildLimit=1;

    try{

        assert.equal(
            reference(
                guarded,valid.builds,observed
            ).targetReached,
            false
        );

        reject(
            valid,
            'posterior-selection-coverage-insufficient'
        );

        assert.ok(
            guarded.lastPosteriorDecision.selectedCoverage
                <0.95
        );

    }finally{

        guarded.buildLimit=5;
    }
});

check('Existing strategy settings preserved',()=>{

    assert.equal(guarded.buildLimit,5);
    assert.equal(guarded.targetCoverage,0.95);
    assert.equal(guarded.buildRiskWeight,0.25);
});

console.log('\n=== LIVE EVIDENCE ===');

check('Live historical evidence remains deferred',()=>{

    const key='p2a: Infernape';

    guarded.inference.process({
        type:'damage',
        id:'guarded-strategy-live-1',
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

    const result=guarded.inference.belief.get(key);

    assert.equal(result.evidenceCount,1);
    assert.equal(result.deferredCount,1);
    assert.equal(result.historicalReplayBudget.used,0);

    reject(result,'no-applied-evidence');
});

check('Adaptive unknown item rejected',()=>{

    const belief=new AdaptiveItemBelief();

    const observation={
        ...observed,item:null
    };

    const result=belief.update(
        'enemy',observation
    );

    reject(
        result,
        'diagnostic-only-candidates',
        observation
    );
});

console.log('\n=== ISOLATION ===');

check('Input immutability',()=>{

    const input=structuredClone(valid);
    const before=structuredClone(input);

    guarded.resolveStrategyBuilds(
        input,observed
    );

    assert.deepEqual(input,before);
});

check('Deterministic selection',()=>{

    assert.deepEqual(
        select(guarded,valid),
        select(guarded,valid)
    );
});

check('Selection probe does not increment counters',()=>{

    assert.equal(guarded.posteriorUses,0);
    assert.equal(guarded.priorUses,0);
});

check('Independent agent configurations',()=>{

    const other=new StrategicAgentDolphin(
        'p1',()=>0.5
    );

    assert.equal(other.guardedPosterior,false);

    assert.equal(
        other.inference.historicalTracking,false
    );

    assert.equal(guarded.guardedPosterior,true);

    assert.equal(other.lastPosteriorDecision,null);
});

assert.equal(checks,28);

console.log('\nSTRATEGY SELECTION: 28/28 PASS');
console.log('GEN4 GUARDED STRATEGY SELECTION: PASS');
