'use strict';

const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');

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
    expandItemBuilds
}=require('../src/gen4_item_build_expansion');

const {
    compareDistributions,
    evaluateStrategyPosterior
}=require('../src/gen4_strategy_posterior_guard');

let checks=0;

function check(name,fn){

    fn();
    checks++;

    console.log(name+': PASS');
}

function equalDistribution(a,b){

    const result=compareDistributions(a,b);

    assert.equal(result.comparable,true);

    assert.ok(result.distance<=1e-9);
}

function evaluate(result){

    const decision=evaluateStrategyPosterior({
        belief:result,
        priorBuilds:result.priorBuilds
    });

    assert.equal(decision.execution_authorized,false);
    assert.equal(decision.ready_for_execution,false);

    return decision;
}

const observed={
    species:'Infernape',
    level:50,
    ability:'Blaze',
    item:null,
    hp:{percent:100},
    status:'',
    boosts:{},
    moves:['Flamethrower']
};

function baseFor(observation){

    return estimateEnemyBuilds(observation)
        .map(build=>({
            ...build,
            candidateId:getCandidateId(build)
        }));
}

console.log('\n=== STANDARD PRIOR ===');

const enemy=new EnemyBelief();

check('Initial prior captured',()=>{

    const r=enemy.update('enemy',observed);

    assert.ok(Array.isArray(r.priorBuilds));

    assert.equal(r.evidenceCount,0);

    equalDistribution(r.priorBuilds,r.builds);

    equalDistribution(
        r.priorBuilds,
        baseFor(r.observed)
    );
});

check('Prior cannot authorize strategy',()=>{

    const decision=evaluate(enemy.get('enemy'));

    assert.equal(decision.eligible,false);

    assert.ok(
        decision.reasons.includes(
            'no-applied-evidence'
        )
    );
});

check('HP update rebuilds prior',()=>{

    const r=enemy.update('enemy',{
        hp:{percent:50}
    });

    equalDistribution(
        r.priorBuilds,
        baseFor(r.observed)
    );

    equalDistribution(r.priorBuilds,r.builds);
});

check('Item reveal rebuilds prior',()=>{

    const r=enemy.update('enemy',{
        item:'Life Orb'
    });

    equalDistribution(
        r.priorBuilds,
        baseFor(r.observed)
    );

    equalDistribution(r.priorBuilds,r.builds);
});

check('Item loss rebuilds prior',()=>{

    const r=enemy.update('enemy',{
        item:''
    });

    equalDistribution(
        r.priorBuilds,
        baseFor(r.observed)
    );

    equalDistribution(r.priorBuilds,r.builds);
});

check('Returned prior is isolated',()=>{

    const before=enemy.get('enemy');

    const changed=enemy.get('enemy');

    changed.priorBuilds[0].probability=999;

    changed.priorBuilds[0].config.item='Choice Scarf';

    assert.deepEqual(
        enemy.get('enemy'),
        before
    );
});

check('Prior and posterior are independent',()=>{

    const record=enemy.records.get('enemy');

    assert.notEqual(
        record.priorBuilds,
        record.builds
    );

    assert.notEqual(
        record.priorBuilds[0].config,
        record.builds[0].config
    );
});

check('Independent opponent records',()=>{

    const before=enemy.get('enemy');

    enemy.update('second',{
        ...observed,
        species:'Garchomp',
        ability:'Sand Veil',
        moves:['Earthquake']
    });

    assert.deepEqual(
        enemy.get('enemy'),
        before
    );
});

console.log('\n=== ADAPTIVE PRIOR ===');

const adaptive=new AdaptiveItemBelief();

function validateAdaptive(r){

    const expanded=expandItemBuilds({
        builds:baseFor(r.observed),
        observed:r.observed,
        stage:r.itemExploration.stage,
        maxCandidates:20000
    });

    assert.equal(expanded.ready,true);

    equalDistribution(
        r.priorBuilds,
        expanded.builds
    );

    equalDistribution(
        r.priorBuilds,
        r.builds
    );
}

check('Expanded prior captured',()=>{

    const r=adaptive.update('enemy',observed);

    validateAdaptive(r);

    assert.equal(
        r.itemExploration.diagnosticOnly,
        true
    );
});

check('Expanded candidate identity preserved',()=>{

    const r=adaptive.get('enemy');

    assert.ok(
        r.priorBuilds.every(
            b=>typeof b.baseCandidateId==='string'
        )
    );
});

check('Stage change rebuilds prior',()=>{

    const record=adaptive.records.get('enemy');

    record.itemExplorationStage=1;

    adaptive.rebuild(record);

    const r=adaptive.get('enemy');

    assert.equal(r.itemExploration.stage,1);

    validateAdaptive(r);
});

check('Expansion is not information gain',()=>{

    const decision=evaluate(
        adaptive.get('enemy')
    );

    assert.equal(decision.eligible,false);

    assert.equal(decision.probabilityDistance,0);
});

check('Adaptive item reveal',()=>{

    validateAdaptive(
        adaptive.update('enemy',{
            item:'Life Orb'
        })
    );
});

check('Adaptive item loss',()=>{

    validateAdaptive(
        adaptive.update('enemy',{
            item:''
        })
    );
});

check('Blocked formal replay has no prior',()=>{

    const limited=new AdaptiveItemBelief({
        maxCandidates:1
    });

    const r=limited.update('enemy',observed);

    assert.equal(
        r.itemExploration.formalEvaluationBlocked,
        true
    );

    assert.equal(r.priorBuilds,null);

    assert.equal(evaluate(r).eligible,false);
});

check('Adaptive prior is isolated',()=>{

    const before=adaptive.get('enemy');

    const changed=adaptive.get('enemy');

    changed.priorBuilds[0].probability=999;

    assert.deepEqual(
        adaptive.get('enemy'),
        before
    );
});

console.log('\n=== REAL HISTORICAL EVIDENCE ===');

const benchmarkPath=path.resolve(
    __dirname,
    'gen4_historical_performance_test.js'
);

const original=fs.readFileSync(
    benchmarkPath,'utf8'
).replace(/\r\n/g,'\n');

const marker="console.log('\\n=== REAL DAMAGE CALCULATION ===');";

assert.equal(original.split(marker).length,2);

const prefix=original.slice(
    0,original.indexOf(marker)
);

const extension=`
const guard=require(
    '../src/gen4_strategy_posterior_guard'
);

const real=new EnemyBelief({
    buildEstimator:()=>structuredClone(builds)
});

const observation={
    species:'Infernape',
    level:50,
    hp:{percent:100},
    item:null,
    ability:'Blaze',
    status:'',
    boosts:{},
    moves:['Flamethrower']
};

const initial=real.update('enemy',observation);

assert.deepEqual(
    initial.priorBuilds,
    initial.builds
);

const options={
    ...input,
    mechanics:'gen4-historical',
    enemyMove:'Flamethrower'
};

assert.equal(
    real.addEvidence(
        'enemy','damage',options,'prior-real-1'
    ),
    true
);

const applied=real.get('enemy');

assert.equal(applied.evidenceCount,1);
assert.equal(applied.deferredCount,0);
assert.equal(applied.contradictions,0);

assert.deepEqual(
    applied.priorBuilds,
    initial.priorBuilds
);

const decision=guard.evaluateStrategyPosterior({
    belief:applied,
    priorBuilds:applied.priorBuilds
});

assert.equal(decision.eligible,true);
assert.ok(decision.probabilityDistance>0);
assert.equal(decision.execution_authorized,false);
assert.equal(decision.ready_for_execution,false);

console.log(JSON.stringify({
    test:'Real information gain',
    probabilityDistance:decision.probabilityDistance,
    status:'PASS'
}));

assert.equal(
    real.addEvidence(
        'enemy','damage',{
            ...options,
            candidateCoverageConfirmed:false
        },
        'prior-deferred-1'
    ),
    true
);

const deferred=real.get('enemy');

assert.equal(deferred.evidenceCount,2);
assert.equal(deferred.deferredCount,1);

assert.deepEqual(
    deferred.priorBuilds,
    applied.priorBuilds
);

assert.deepEqual(
    deferred.builds,
    applied.builds
);

console.log('Deferred evidence preserves distributions: PASS');

const refreshed=real.update('enemy',{
    hp:{percent:50}
});

assert.deepEqual(
    refreshed.priorBuilds,
    initial.priorBuilds
);

assert.deepEqual(
    refreshed.builds,
    deferred.builds
);

console.log('Historical replay baseline preserved: PASS');

const limited=new EnemyBelief({
    buildEstimator:()=>structuredClone(builds),
    maxHistoricalReplayEvaluations:1
});

limited.update('enemy',observation);

limited.addEvidence(
    'enemy','damage',options,'prior-budget-1'
);

const blocked=limited.get('enemy');

assert.equal(blocked.deferredCount,1);

assert.deepEqual(
    blocked.priorBuilds,
    blocked.builds
);

assert.equal(
    guard.evaluateStrategyPosterior({
        belief:blocked,
        priorBuilds:blocked.priorBuilds
    }).eligible,
    false
);

console.log('Budget deferral protection: PASS');

console.log('REAL EVIDENCE CHECKS: 4/4 PASS');
`;

check('Real historical prior integration',()=>{

    const instance=new Module(
        benchmarkPath,module
    );

    instance.filename=benchmarkPath;

    instance.paths=Module._nodeModulePaths(
        path.dirname(benchmarkPath)
    );

    instance._compile(
        prefix+'\n'+extension,
        benchmarkPath
    );
});

check('Deterministic prior reconstruction',()=>{

    const a=new EnemyBelief();
    const b=new EnemyBelief();

    assert.deepEqual(
        a.update('enemy',observed),
        b.update('enemy',observed)
    );
});

check('Reset removes prior records',()=>{

    const belief=new EnemyBelief();

    belief.update('enemy',observed);

    belief.reset();

    assert.equal(belief.get('enemy'),null);
});

assert.equal(checks,19);

console.log('\nPRIOR TESTS: 19/19 PASS');
console.log('NESTED REAL EVIDENCE: 4/4 PASS');
console.log('GEN4 STRATEGY PRIOR: PASS');
