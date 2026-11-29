'use strict';

const assert=require('node:assert/strict');

const {
    AdaptiveItemBelief
}=require('../src/gen4_adaptive_item_belief');

const {
    predictObservedDamage
}=require('../src/gen4_observed_damage');

const {
    expandItemBuilds
}=require('../src/gen4_item_build_expansion');

const {
    hasAppliedEvidence
}=require('../src/posterior_evidence_guard');

const observed={
    species:'Infernape',
    ability:'Blaze',
    item:null,
    hp:100,
    status:'',
    boosts:{},
    moves:['Flamethrower']
};

const own={
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    item:''
};

function estimator(o){
    return [{
        candidateId:'base',
        probability:1,
        maxHP:151,
        config:{
            species:'Infernape',
            level:50,
            nature:'Hardy',
            ability:o.ability,
            item:o.item??'',
            status:o.status||'',
            boosts:{...o.boosts},
            curHP:Math.ceil(151*o.hp/100),
            evs:{atk:252,spa:252}
        }
    }];
}

const effects={
    embargo:false,
    gastroacid:false
};

const options={
    mechanics:'gen4-observed',
    own,
    enemyMove:'Flamethrower',
    attackerEffects:effects,
    defenderEffects:effects,
    fieldContext:{
        weather:'',
        reflect:false,
        lightScreen:false,
        gravity:false,
        trickRoom:false
    },
    critical:false,
    completeContext:true,
    candidateCoverageConfirmed:true,
    reliability:0.95
};

function fixture(settings={},patch={}){
    const b=new AdaptiveItemBelief({
        buildEstimator:estimator,
        ...settings
    });

    b.update('enemy',{
        ...structuredClone(observed),
        ...patch
    });

    return b;
}

function rolls(config){
    const result=predictObservedDamage({
        ...options,
        attacker:config,
        defender:own,
        move:options.enemyMove
    });

    assert.equal(result.ready,true);

    return result.prediction.rolls;
}

function mass(builds){
    return builds.reduce(
        (sum,b)=>sum+b.probability,0
    );
}

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

const base=estimator(observed)[0];

const normalDamage=rolls(base.config)[0];

const input={
    ...options,
    observedDamage:normalDamage
};

check('Initial item expansion',()=>{
    const b=fixture();
    const r=b.get('enemy');

    assert.equal(r.itemExploration.stage,0);
    assert.ok(r.builds.length>1);
    assert.equal(
        r.itemExploration.itemCoverageConfirmed,false
    );
    assert.ok(Math.abs(mass(r.builds)-1)<1e-9);
});

check('Matching diagnostic remains deferred',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',input,'d1');

    const r=b.get('enemy');

    assert.equal(r.itemExploration.stage,0);
    assert.equal(
        r.itemExploration.diagnosticContradictions,0
    );
    assert.equal(r.deferredCount,1);
    assert.equal(hasAppliedEvidence(r),false);
});

check('Diagnostic does not modify formal prior',()=>{
    const b=fixture();
    const before=b.get('enemy').builds;

    b.addEvidence('enemy','damage',input,'d1');

    assert.deepEqual(b.get('enemy').builds,before);
});

check('Contradiction expands all stages',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...input,
        observedDamage:9999
    },'d1');

    const r=b.get('enemy');

    assert.equal(r.itemExploration.stage,2);
    assert.deepEqual(
        r.itemExploration.attempts.map(a=>a.stage),
        [0,1,2]
    );

    assert.equal(
        r.itemExploration.diagnosticContradictions,1
    );
    assert.equal(r.contradictions,0);
    assert.equal(r.deferredCount,1);
    assert.equal(hasAppliedEvidence(r),false);
});

check('Expanded stage replays all observations',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',input,'d1');

    b.addEvidence('enemy','damage',{
        ...input,
        observedDamage:9999
    },'d2');

    const r=b.get('enemy');

    assert.equal(r.evidenceCount,2);
    assert.equal(r.deferredCount,2);
    assert.equal(r.itemExploration.stage,2);

    assert.ok(
        r.itemExploration.attempts.every(
            a=>a.contradictions===1
        )
    );
});

check('Stage remains monotonic',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...input,
        observedDamage:9999
    },'d1');

    b.update('enemy',{hp:100});

    const r=b.get('enemy');

    assert.equal(r.itemExploration.stage,2);
    assert.equal(
        r.itemExploration.attempts[0].stage,2
    );
});

check('Expansion budget exceeded',()=>{
    const b=fixture({maxCandidates:10});

    b.addEvidence('enemy','damage',{
        ...input,
        observedDamage:9999
    },'d1');

    const r=b.get('enemy');

    assert.equal(r.itemExploration.budgetExceeded,true);
    assert.equal(r.itemExploration.stage,0);
    assert.equal(
        r.deferredDetails[0].reason,
        'item-candidate-limit'
    );

    assert.equal(hasAppliedEvidence(r),false);
});

check('Initial budget exceeded',()=>{
    const b=fixture({maxCandidates:1});
    const r=b.get('enemy');

    assert.equal(r.itemExploration.budgetExceeded,true);
    assert.equal(r.builds.length,1);
    assert.equal(
        r.itemExploration.itemCoverageConfirmed,false
    );
});

check('Maximum exploration stage',()=>{
    const b=fixture({maxStage:1});

    b.addEvidence('enemy','damage',{
        ...input,
        observedDamage:9999
    },'d1');

    assert.equal(
        b.get('enemy').itemExploration.stage,1
    );
});

check('Incomplete context does not expand',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...input,
        completeContext:false
    },'d1');

    const r=b.get('enemy');

    assert.equal(r.itemExploration.stage,0);
    assert.equal(r.deferredCount,1);
});

check('Unknown critical does not expand',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...input,
        critical:null
    },'d1');

    const r=b.get('enemy');

    assert.equal(r.itemExploration.stage,0);
    assert.equal(r.itemExploration.unresolved,true);
    assert.equal(r.deferredCount,1);
});

check('Known item formal replay',()=>{
    const b=fixture({}, {item:'Life Orb'});

    const damage=rolls({
        ...base.config,
        item:'Life Orb'
    })[0];

    b.addEvidence('enemy','damage',{
        ...input,
        observedDamage:damage
    },'d1');

    const r=b.get('enemy');

    assert.equal(r.builds.length,1);
    assert.equal(r.builds[0].config.item,'Life Orb');
    assert.equal(r.deferredCount,0);
    assert.equal(r.contradictions,0);
    assert.equal(
        r.itemExploration.itemCoverageConfirmed,true
    );
});

check('Known empty item',()=>{
    const b=fixture({}, {item:''});

    b.addEvidence('enemy','damage',input,'d1');

    const r=b.get('enemy');

    assert.equal(r.builds.length,1);
    assert.equal(r.builds[0].config.item,'');
    assert.equal(r.deferredCount,0);
});

check('External coverage still required',()=>{
    const b=fixture({}, {item:''});

    b.addEvidence('enemy','damage',{
        ...input,
        candidateCoverageConfirmed:false
    },'d1');

    assert.equal(b.get('enemy').deferredCount,1);
});

check('Unknown historical item stays unresolved',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',input,'d1');
    b.update('enemy',{item:'Life Orb'});

    const r=b.get('enemy');

    assert.equal(r.itemExploration.historyUnsafe,true);
    assert.equal(r.deferredCount,1);
    assert.equal(
        r.deferredDetails[0].reason,
        'historical-state-transition-unresolved'
    );
});

check('Known historical item transition deferred',()=>{
    const b=fixture({}, {item:''});

    b.addEvidence('enemy','damage',input,'d1');
    b.update('enemy',{item:'Life Orb'});

    const r=b.get('enemy');

    assert.equal(r.itemExploration.historyUnsafe,true);
    assert.equal(r.deferredCount,1);
});

check('Ability transition deferred',()=>{
    const b=fixture({}, {item:''});

    b.addEvidence('enemy','damage',input,'d1');
    b.update('enemy',{ability:'Pressure'});

    const r=b.get('enemy');

    assert.equal(r.itemExploration.historyUnsafe,true);
    assert.equal(r.deferredCount,1);
});

check('Legacy evidence deferred',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...input,
        mechanics:'legacy'
    },'d1');

    const r=b.get('enemy');

    assert.equal(r.deferredCount,1);
    assert.equal(
        r.deferredDetails[0].reason,
        'unsupported-adaptive-evidence'
    );
});

check('Duplicate evidence rejected',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',input,'d1');

    const before=b.get('enemy');

    assert.equal(
        b.addEvidence('enemy','damage',input,'d1'),
        false
    );

    assert.deepEqual(b.get('enemy'),before);
});

check('Invalid evidence rollback',()=>{
    const b=fixture();
    const before=b.get('enemy');

    assert.throws(()=>b.addEvidence(
        'enemy','damage',{
            ...input,
            observedDamage:-1
        },'invalid'
    ));

    assert.deepEqual(b.get('enemy'),before);
});

check('Returned state immutability',()=>{
    const b=fixture();
    const before=b.get('enemy');
    const result=b.get('enemy');

    result.itemExploration.stage=99;
    result.builds[0].config.item='Invalid';

    assert.deepEqual(b.get('enemy'),before);
});

check('Invalid settings rejected',()=>{
    assert.throws(()=>fixture({maxCandidates:0}));
    assert.throws(()=>fixture({maxStage:3}));
});

console.log('Adaptive item belief scenarios:',count);
console.log('GEN4 ADAPTIVE ITEM BELIEF: PASS');
