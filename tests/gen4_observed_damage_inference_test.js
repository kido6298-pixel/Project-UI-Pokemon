'use strict';

const assert=require('node:assert/strict');

const {
    updateBuildsFromObservedDamage:update
}=require('../src/gen4_observed_damage_inference');

const {
    predictObservedDamage:predict
}=require('../src/gen4_observed_damage');

const {
    updateBuildsFromDamage:legacy
}=require('../src/enemy_damage_inference');

const attacker={
    species:'Infernape',
    level:50,
    nature:'Hardy',
    ability:'Pressure',
    item:'',
    evs:{atk:252,spa:252}
};

const own={
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    item:''
};

const defaults={
    builds:[
        {
            candidateId:'normal',
            probability:0.5,
            config:{...attacker}
        },
        {
            candidateId:'lifeorb',
            probability:0.5,
            config:{...attacker,item:'Life Orb'}
        }
    ],
    own,
    enemyMove:'Flamethrower',
    observedDamage:90,
    attackerEffects:{
        embargo:false,
        gastroacid:false
    },
    defenderEffects:{
        embargo:false,
        gastroacid:false
    },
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

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function run(options={}){
    return update({
        ...structuredClone(defaults),
        ...options
    });
}

function near(a,b){
    assert.ok(Math.abs(a-b)<1e-12);
}

function mass(result,id){
    return result.builds.find(
        b=>b.candidateId===id
    ).probability;
}

function rolls(config,options={}){
    const r=predict({
        attacker:config,
        defender:own,
        move:defaults.enemyMove,
        attackerEffects:defaults.attackerEffects,
        defenderEffects:defaults.defenderEffects,
        fieldContext:defaults.fieldContext,
        critical:false,
        completeContext:true,
        ...options
    });

    assert.equal(r.ready,true);

    return r.prediction.rolls;
}

const normalRolls=rolls(attacker);

const orbRolls=rolls({
    ...attacker,item:'Life Orb'
});

const normalOnly=normalRolls.find(
    n=>!orbRolls.includes(n)
);

const orbOnly=orbRolls.find(
    n=>!normalRolls.includes(n)
);

assert.ok(Number.isInteger(normalOnly));
assert.ok(Number.isInteger(orbOnly));

check('Life Orb posterior increases',()=>{
    const r=run({observedDamage:orbOnly});

    assert.equal(r.deferred,false);
    assert.equal(r.contradiction,false);
    assert.ok(mass(r,'lifeorb')>0.5);
});

check('Normal item posterior increases',()=>{
    const r=run({observedDamage:normalOnly});

    assert.ok(mass(r,'normal')>0.5);
});

check('Posterior normalization',()=>{
    const r=run({observedDamage:orbOnly});

    near(
        r.builds.reduce(
            (sum,b)=>sum+b.probability,0
        ),1
    );
});

check('Legacy posterior equivalence',()=>{
    for(const observedDamage of new Set([
        ...normalRolls,...orbRolls
    ])){
        const a=run({observedDamage});

        const b=legacy({
            builds:defaults.builds,
            own,
            enemyMove:defaults.enemyMove,
            observedDamage,
            reliability:defaults.reliability
        });

        for(const id of ['normal','lifeorb']){
            near(mass(a,id),mass(b,id));
        }
    }
});

check('Embargo removes item distinction',()=>{
    const r=run({
        observedDamage:normalOnly,
        attackerEffects:{
            embargo:true,
            gastroacid:false
        }
    });

    assert.equal(r.contradiction,false);

    near(mass(r,'normal'),0.5);
    near(mass(r,'lifeorb'),0.5);
});

check('Unequal prior preserved under Embargo',()=>{
    const builds=structuredClone(defaults.builds);

    builds[0].probability=0.8;
    builds[1].probability=0.2;

    const r=run({
        builds,
        observedDamage:normalOnly,
        attackerEffects:{
            embargo:true,
            gastroacid:false
        }
    });

    near(mass(r,'normal'),0.8);
    near(mass(r,'lifeorb'),0.2);
});

check('Critical damage posterior',()=>{
    const normal=rolls(attacker,{critical:true});

    const orb=rolls({
        ...attacker,item:'Life Orb'
    },{critical:true});

    const observedDamage=orb.find(
        n=>!normal.includes(n)
    );

    const r=run({
        critical:true,
        observedDamage
    });

    assert.ok(mass(r,'lifeorb')>0.5);
});

check('Contradiction preserves prior',()=>{
    const r=run({observedDamage:9999});

    assert.equal(r.contradiction,true);
    assert.equal(r.deferred,false);

    assert.deepEqual(
        r.builds,defaults.builds
    );
});

check('Strict likelihood',()=>{
    const r=run({
        observedDamage:orbOnly,
        reliability:1
    });

    near(mass(r,'normal'),0);
    near(mass(r,'lifeorb'),1);
});

check('Strict contradiction',()=>{
    const r=run({
        observedDamage:9999,
        reliability:1
    });

    assert.equal(r.contradiction,true);
    assert.equal(r.evidence,0);
    assert.deepEqual(r.builds,defaults.builds);
});

for(const [name,options,reason] of [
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
    ],
    [
        'Unknown weather',
        {
            fieldContext:{
                ...defaults.fieldContext,
                weather:null
            }
        },
        'unresolved-candidate'
    ]
]){
    check(name+' deferred',()=>{
        const r=run(options);

        assert.equal(r.deferred,true);
        assert.equal(r.contradiction,false);
        assert.equal(r.reason,reason);

        assert.deepEqual(
            r.builds,defaults.builds
        );
    });
}

check('One unresolved candidate defers all',()=>{
    const builds=structuredClone(defaults.builds);

    builds[1].config.item=null;

    const r=run({
        builds,
        observedDamage:normalOnly
    });

    assert.equal(r.deferred,true);
    assert.deepEqual(r.builds,builds);
});

check('Zero mass unresolved candidate skipped',()=>{
    const builds=structuredClone(defaults.builds);

    builds[0].probability=1;
    builds[1].probability=0;
    builds[1].config.item=null;

    const r=run({
        builds,
        observedDamage:normalOnly
    });

    assert.equal(r.deferred,false);
    assert.equal(r.contradiction,false);
    near(mass(r,'normal'),1);
});

check('Zero mass cannot resolve contradiction',()=>{
    const builds=structuredClone(defaults.builds);

    builds[0].probability=1;
    builds[1].probability=0;

    const r=run({
        builds,
        observedDamage:orbOnly
    });

    assert.equal(r.contradiction,true);
});

check('Tolerance matches legacy',()=>{
    const observedDamage=normalOnly;

    const a=run({
        observedDamage,
        tolerance:2
    });

    const b=legacy({
        builds:defaults.builds,
        own,
        enemyMove:defaults.enemyMove,
        observedDamage,
        tolerance:2,
        reliability:defaults.reliability
    });

    for(const id of ['normal','lifeorb']){
        near(mass(a,id),mass(b,id));
    }
});

check('Duplicate identity rejected',()=>{
    const builds=structuredClone(defaults.builds);

    builds[1].candidateId=builds[0].candidateId;

    assert.throws(()=>run({builds}));
});

check('Invalid probability rejected',()=>{
    const builds=structuredClone(defaults.builds);

    builds[0].probability=-1;

    assert.throws(()=>run({builds}));
});

check('Zero prior mass rejected',()=>{
    const builds=structuredClone(defaults.builds);

    for(const b of builds){
        b.probability=0;
    }

    assert.throws(()=>run({builds}));
});

check('Invalid observation rejected',()=>{
    assert.throws(()=>run({observedDamage:0}));
    assert.throws(()=>run({observedDamage:1.5}));
});

check('Invalid reliability rejected',()=>{
    assert.throws(()=>run({reliability:1.1}));
    assert.throws(()=>run({reliability:NaN}));
});

check('Invalid tolerance rejected',()=>{
    assert.throws(()=>run({tolerance:-1}));
});

check('Input immutability',()=>{
    const input=structuredClone(defaults);
    const before=structuredClone(input);

    update(input);

    assert.deepEqual(input,before);
});

console.log('Observed damage inference scenarios:',count);

console.log(JSON.stringify({
    normalOnly,
    orbOnly,
    normalObservation:run({
        observedDamage:normalOnly
    }).builds.map(b=>({
        id:b.candidateId,
        probability:b.probability
    })),
    orbObservation:run({
        observedDamage:orbOnly
    }).builds.map(b=>({
        id:b.candidateId,
        probability:b.probability
    }))
}));

console.log('GEN4 OBSERVED DAMAGE INFERENCE: PASS');
