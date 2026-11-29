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

function fixture(species='Bronzong',item=null){
    const belief=new AdaptiveItemBelief({
        maxStage:2,
        maxCandidates:20000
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

function transition(belief){
    return belief.get('enemy')
        .itemExploration.candidateTransition;
}

function close(a,b){
    assert.ok(
        Math.abs(a-b)<1e-9,
        `${a} != ${b}`
    );
}

function forceStage(belief,stage){
    // Test-only stage control.
    belief.records.get('enemy')
        .itemExplorationStage=stage;

    return belief.update('enemy',{});
}

function addHistorical(belief){
    return belief.addEvidence(
        'enemy',
        'damage',
        {
            mechanics:'gen4-historical',
            enemyMove:'Flamethrower',
            observedDamage:50,
            completeContext:true,
            candidateCoverageConfirmed:false
        },
        'history1'
    );
}

check('T1: Initial candidate metadata',()=>{
    const belief=fixture();
    const t=transition(belief);

    assert.equal(t.initialized,false);
    assert.equal(t.previousCount,0);
    assert.equal(t.nextCount,234);
    assert.equal(t.addedCount,234);
    assert.equal(t.changed,false);

    close(t.addedPriorMass,1);
});

check('T2: Stable rebuild retains all candidates',()=>{
    const belief=fixture();

    belief.update('enemy',{});

    const t=transition(belief);

    assert.equal(t.initialized,true);
    assert.equal(t.changed,false);
    assert.equal(t.retainedCount,234);
    assert.equal(t.addedCount,0);
    assert.equal(t.removedCount,0);

    close(t.retainedPriorMass,1);
});

check('T3: Stage 0 to 1 transition',()=>{
    const belief=fixture();

    forceStage(belief,1);

    const t=transition(belief);

    assert.equal(t.previousCount,234);
    assert.equal(t.nextCount,572);
    assert.equal(t.retainedCount,234);
    assert.equal(t.addedCount,338);
    assert.equal(t.removedCount,0);
    assert.equal(t.changed,true);
});

check('T4: Stage 1 to 2 transition',()=>{
    const belief=fixture();

    forceStage(belief,1);
    forceStage(belief,2);

    const t=transition(belief);

    assert.equal(t.previousCount,572);
    assert.equal(t.nextCount,5486);
    assert.equal(t.retainedCount,572);
    assert.equal(t.addedCount,4914);
    assert.equal(t.removedCount,0);
});

check('T5: Direct expansion retains candidate lineage',()=>{
    const belief=fixture();

    forceStage(belief,2);

    const t=transition(belief);

    assert.equal(t.previousCount,234);
    assert.equal(t.nextCount,5486);
    assert.equal(t.retainedCount,234);
    assert.equal(t.addedCount,5252);
});

check('T6: Expanded prior mass is normalized',()=>{
    const belief=fixture();

    forceStage(belief,1);

    const t=transition(belief);

    close(
        t.retainedPriorMass+t.addedPriorMass,
        1
    );

    assert.ok(t.addedPriorMass>0);
    assert.ok(t.retainedPriorMass>0);
});

check('T7: Prior reconstruction does not transfer posterior',()=>{
    const belief=fixture();

    forceStage(belief,2);

    const t=transition(belief);

    assert.equal(t.priorRebuilt,true);
    assert.equal(t.posteriorTransferred,false);
});

check('T8: Expansion does not promote coverage',()=>{
    const belief=fixture();

    forceStage(belief,2);

    assert.equal(
        transition(belief).coveragePromoted,
        false
    );

    assert.equal(
        belief.get('enemy')
            .itemExploration.itemCoverageConfirmed,
        false
    );
});

check('T9: Item reveal records candidate removal',()=>{
    const belief=fixture('Infernape');

    belief.update('enemy',{
        item:'Life Orb'
    });

    const t=transition(belief);

    assert.equal(t.changed,true);
    assert.ok(t.removedCount>0);
});

check('T10: Known item remains constrained',()=>{
    const belief=fixture(
        'Infernape','Life Orb'
    );

    const result=belief.get('enemy');

    assert.ok(result.builds.every(
        b=>b.config.item==='Life Orb'
    ));

    assert.equal(
        result.itemExploration.itemCoverageConfirmed,
        true
    );
});

check('T11: Historical guard survives expansion',()=>{
    const belief=fixture();

    assert.equal(addHistorical(belief),true);

    const initial=belief.get('enemy');

    assert.equal(initial.deferredCount,1);

    assert.ok(initial.deferredDetails.some(
        d=>d.reason==='candidate-coverage-unconfirmed'
    ));

    forceStage(belief,2);

    const result=belief.get('enemy');

    assert.equal(result.deferredCount,1);

    assert.ok(result.deferredDetails.some(
        d=>d.reason===
            'historical-candidate-set-changed'
    ));

    assert.equal(
        transition(belief).changed,
        true
    );
});

check('T12: Historical evaluation is not invoked after expansion',()=>{
    const original=
        EnemyBelief.prototype.evaluateEvidence;

    let calls=0;

    EnemyBelief.prototype.evaluateEvidence=
        function(evidence,builds){

            calls++;

            return {
                deferred:true,
                contradiction:false,
                reason:'transition-probe',
                unresolvedCount:builds.length,
                builds
            };
        };

    try {
        const belief=fixture();

        addHistorical(belief);

        const before=calls;

        assert.equal(before,1);

        forceStage(belief,2);

        assert.equal(calls,before);

    } finally {
        EnemyBelief.prototype.evaluateEvidence=
            original;
    }
});

check('T13: Returned metadata is isolated',()=>{
    const belief=fixture();

    const t=transition(belief);

    t.nextCount=999;

    assert.equal(
        transition(belief).nextCount,
        234
    );
});

check('T14: Expansion results are deterministic',()=>{
    const a=fixture();
    const b=fixture();

    forceStage(a,2);
    forceStage(b,2);

    assert.deepEqual(
        a.get('enemy'),
        b.get('enemy')
    );
});

check('T15: Repeated stable rebuild is deterministic',()=>{
    const belief=fixture();

    forceStage(belief,2);

    belief.update('enemy',{});

    const first=belief.get('enemy');

    belief.update('enemy',{});

    assert.deepEqual(
        first,
        belief.get('enemy')
    );
});

check('T16: Valid damage input remains deferred without coverage',()=>{
    const belief=fixture();

    const before=belief.get('enemy').builds;

    assert.equal(addHistorical(belief),true);

    const result=belief.get('enemy');

    assert.equal(result.deferredCount,1);
    assert.equal(result.contradictions,0);

    assert.ok(result.deferredDetails.some(
        d=>d.reason==='candidate-coverage-unconfirmed'
    ));

    assert.deepEqual(result.builds,before);
});

assert.equal(checks,16);

console.log('Transition checks:',checks);
console.log('ADAPTIVE STAGE TRANSITION: PASS');
