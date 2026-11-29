'use strict';

const assert=require('node:assert/strict');
const {EnemyBelief}=require('../src/enemy_belief');
const {
    updateBuildsFromObservedDamage:update
}=require('../src/gen4_observed_damage_inference');
const {
    predictObservedDamage:predict
}=require('../src/gen4_observed_damage');
const {
    hasAppliedEvidence
}=require('../src/posterior_evidence_guard');

const observed={
    species:'Infernape',
    hp:100,
    ability:'Blaze',
    item:null,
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
    return [
        ['normal',''],
        ['lifeorb','Life Orb']
    ].map(([candidateId,item])=>({
        candidateId,
        probability:0.5,
        maxHP:151,
        config:{
            species:'Infernape',
            level:50,
            nature:'Hardy',
            ability:o.ability,
            item:o.item??item,
            status:o.status||'',
            boosts:{...o.boosts},
            curHP:Math.ceil(151*o.hp/100),
            evs:{atk:252,spa:252}
        }
    }));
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

function fixture(){
    const b=new EnemyBelief({
        buildEstimator:estimator
    });

    b.update('enemy',structuredClone(observed));
    return b;
}

function rolls(config){
    const r=predict({
        ...options,
        attacker:config,
        defender:own,
        move:options.enemyMove
    });

    assert.equal(r.ready,true);
    return r.prediction.rolls;
}

const base=fixture().get('enemy').builds;
const normal=rolls(base[0].config);
const orb=rolls(base[1].config);

const damage=orb.find(n=>!normal.includes(n));
assert.ok(Number.isInteger(damage));

const input={
    ...options,
    observedDamage:damage
};

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function mass(r,id){
    return r.builds.find(
        b=>b.candidateId===id
    ).probability;
}

function near(a,b){
    assert.ok(Math.abs(a-b)<1e-12);
}

check('Observed damage route',()=>{
    const b=fixture();

    assert.equal(
        b.addEvidence('enemy','damage',input,'d1'),
        true
    );

    const r=b.get('enemy');

    assert.equal(r.evidenceCount,1);
    assert.equal(r.deferredCount,0);
    assert.equal(r.contradictions,0);
    assert.ok(mass(r,'lifeorb')>0.5);
    assert.equal(hasAppliedEvidence(r),true);
});

check('Direct posterior equivalence',()=>{
    const b=fixture();

    const expected=update({
        ...input,
        builds:b.get('enemy').builds
    });

    b.addEvidence('enemy','damage',input,'d1');

    for(const id of ['normal','lifeorb']){
        near(
            mass(b.get('enemy'),id),
            mass(expected,id)
        );
    }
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

for(const [name,patch,reason] of [
    [
        'Unconfirmed coverage',
        {candidateCoverageConfirmed:false},
        'candidate-coverage-unconfirmed'
    ],
    [
        'Incomplete context',
        {completeContext:false},
        'incomplete-damage-context'
    ],
    [
        'Unknown critical',
        {critical:null},
        'unresolved-candidate'
    ],
    [
        'Unsupported move',
        {enemyMove:'Gyro Ball'},
        'unresolved-candidate'
    ]
]){
    check(name+' deferred',()=>{
        const b=fixture();

        b.addEvidence('enemy','damage',{
            ...input,...patch
        },'d1');

        const r=b.get('enemy');

        assert.equal(r.deferredCount,1);
        assert.equal(r.contradictions,0);
        assert.equal(r.deferredDetails[0].reason,reason);
        assert.equal(hasAppliedEvidence(r),false);

        near(mass(r,'normal'),0.5);
        near(mass(r,'lifeorb'),0.5);
    });
}

check('Contradiction preserves prior',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...input,
        observedDamage:9999
    },'d1');

    const r=b.get('enemy');

    assert.equal(r.contradictions,1);
    assert.equal(r.deferredCount,0);
    assert.equal(hasAppliedEvidence(r),false);
    near(mass(r,'normal'),0.5);
    near(mass(r,'lifeorb'),0.5);
});

check('Multiple distinct observations',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',input,'d1');
    const first=mass(b.get('enemy'),'lifeorb');

    b.addEvidence('enemy','damage',input,'d2');
    const second=mass(b.get('enemy'),'lifeorb');

    assert.ok(second>first);
    assert.equal(b.get('enemy').evidenceCount,2);
});

check('Historical HP retained',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',input,'d1');

    const before=mass(b.get('enemy'),'lifeorb');

    b.update('enemy',{hp:20});

    const r=b.get('enemy');

    near(mass(r,'lifeorb'),before);
    assert.equal(r.observed.hp,20);
});

check('Evidence snapshot immutability',()=>{
    const b=fixture();
    const supplied=structuredClone(input);

    b.addEvidence('enemy','damage',supplied,'d1');

    const before=mass(b.get('enemy'),'lifeorb');

    supplied.critical=true;
    supplied.fieldContext.weather='Rain';

    b.update('enemy',{hp:100});

    near(mass(b.get('enemy'),'lifeorb'),before);
});

check('Invalid evidence transaction rollback',()=>{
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

check('Legacy route remains available',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        own,
        enemyMove:'Flamethrower',
        observedDamage:damage,
        reliability:0.95
    },'legacy1');

    const r=b.get('enemy');

    assert.equal(r.deferredCount,0);
    assert.equal(r.contradictions,0);
    assert.ok(mass(r,'lifeorb')>0.5);
});

console.log('Observed damage belief scenarios:',count);
console.log('GEN4 OBSERVED DAMAGE BELIEF: PASS');
