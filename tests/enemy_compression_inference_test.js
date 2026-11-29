'use strict';

const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');

const {
    estimateHiddenPowerAwareBuilds
}=require('../src/enemy_hidden_power_estimator');

const {getCandidateId}=require('../src/enemy_candidate_identity');

const {
    compressCandidates,
    restoreCandidates
}=require('../src/enemy_safe_compression');

const {
    updateBuildsFromDamage
}=require('../src/enemy_damage_inference');

const {
    updateBuildsFromOrder
}=require('../src/enemy_order_inference');

const {
    updateBuildsFromDealtDamage
}=require('../src/enemy_defense_inference');

const {predictDamage}=require('../src/damage');

const own={
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    item:'',
    evs:{},
    status:'',
    boosts:{}
};

const cases=[
    ['Zapdos','Pressure','Ice',0],
    ['Zapdos','Pressure','Ice',1],
    ['Zapdos','Pressure','Ice',2],
    ['Zapdos','Pressure',null,0],
    ['Bronzong','Levitate','Fire',0],
    ['Heatran','Flash Fire','Grass',0]
];

let maximumError=0;
let fullTime=0;
let compressedTime=0;
let checks=0;

function compare(
    label,
    builds,
    updater,
    options
){
    const snapshot=structuredClone(builds);

    let start=performance.now();

    const full=updater({
        ...options,
        builds
    });

    const elapsedFull=performance.now()-start;

    start=performance.now();

    const groups=compressCandidates(builds);

    const representatives=groups.map(g=>({
        ...g.representative,
        probability:g.probability
    }));

    const compressed=updater({
        ...options,
        builds:representatives
    });

    assert.equal(
        compressed.contradiction,
        full.contradiction
    );

    const posterior=new Map(
        compressed.builds.map(b=>[
            b.candidateId,b.probability
        ])
    );

    const restored=restoreCandidates(
        groups.map(g=>{
            const probability=posterior.get(
                g.representative.candidateId
            );

            assert.ok(Number.isFinite(probability));

            return {...g,probability};
        })
    );

    const elapsedCompressed=
        performance.now()-start;

    assert.equal(restored.length,full.builds.length);

    const expected=new Map(
        full.builds.map(b=>[
            b.candidateId,b.probability
        ])
    );

    let error=0;

    for(const b of restored){
        assert.ok(expected.has(b.candidateId));

        error=Math.max(
            error,
            Math.abs(
                b.probability-
                expected.get(b.candidateId)
            )
        );
    }

    assert.ok(error<1e-12,
        'Posterior mismatch: '+label);

    assert.ok(Math.abs(
        restored.reduce(
            (s,b)=>s+b.probability,0
        )-1
    )<1e-9);

    if(Number.isFinite(full.evidence)){
        assert.ok(
            Math.abs(
                full.evidence-compressed.evidence
            )<1e-12
        );
    }

    assert.deepEqual(builds,snapshot);

    maximumError=Math.max(maximumError,error);

    fullTime+=elapsedFull;
    compressedTime+=elapsedCompressed;
    checks++;

    console.log(
        label+
        ': '+builds.length+
        ' -> '+groups.length+
        ', error='+error.toExponential(3)+
        ', full='+elapsedFull.toFixed(3)+'ms'+
        ', compressed='+
        elapsedCompressed.toFixed(3)+'ms'
    );

    return restored;
}

for(const [species,ability,type,stage] of cases){
    const move=type
        ? 'Hidden Power '+type
        : 'Hidden Power';

    const observed={
        species,
        ability,
        moves:[move],
        hp:{percent:100}
    };

    const builds=estimateHiddenPowerAwareBuilds(
        observed,{stage}
    ).map(b=>({
        ...b,
        candidateId:getCandidateId(b)
    }));

    const truth=builds[0];

    const {resolveHiddenPowerMove}=require(
        '../src/enemy_hidden_power_move'
    );

    const resolved=resolveHiddenPowerMove({
        attacker:truth.config,
        move
    });

    const prediction=predictDamage({
        attacker:truth.config,
        defender:own,
        move:resolved.move,
        moveOptions:resolved.moveOptions
    });

    assert.ok(prediction.max>0);

    const label=species+
        ' / '+move+
        ' / Stage '+stage;

    console.log('\n=== '+label+' ===');

    const damagePosterior=compare(
        'Hidden Power damage',
        builds,
        updateBuildsFromDamage,{
            own,
            enemyMove:move,
            observedDamage:prediction.max,
            resolveHiddenPower:true,
            reliability:0.95
        }
    );

    const orderPosterior=compare(
        'Normal order',
        damagePosterior,
        updateBuildsFromOrder,{
            own,
            ownFirst:true,
            reliability:0.98
        }
    );

    compare(
        'Trick Room order',
        damagePosterior,
        updateBuildsFromOrder,{
            own,
            ownFirst:true,
            trickRoom:true,
            reliability:0.98
        }
    );

    const incoming=predictDamage({
        attacker:own,
        defender:truth.config,
        move:'Crunch'
    });

    const after=Math.min(
        99,
        Math.ceil(
            100*(truth.maxHP-incoming.max)/
            truth.maxHP
        )
    );

    assert.ok(after>0&&after<100);

    compare(
        'Dealt damage',
        orderPosterior,
        updateBuildsFromDealtDamage,{
            own,
            ownMove:'Crunch',
            before:100,
            after,
            reliability:0.95
        }
    );

    compare(
        'Impossible damage',
        builds,
        updateBuildsFromDamage,{
            own,
            enemyMove:move,
            observedDamage:999,
            resolveHiddenPower:true,
            reliability:0.95
        }
    );
}

console.log('\n=== COMPRESSION SUMMARY ===');
console.log('Checks:',checks);
console.log('Maximum posterior error:',maximumError);
console.log('Full calculation ms:',fullTime.toFixed(3));
console.log('Compressed calculation ms:',
    compressedTime.toFixed(3));

console.log('Speed ratio:',
    (fullTime/compressedTime).toFixed(3)+'x');

console.log('Hidden Power damage equivalence: PASS');
console.log('Normal order equivalence: PASS');
console.log('Trick Room equivalence: PASS');
console.log('Dealt damage equivalence: PASS');
console.log('Contradiction equivalence: PASS');
console.log('Sequential posterior equivalence: PASS');
console.log('Probability conservation: PASS');
console.log('Input immutability: PASS');

console.log('COMPRESSION INFERENCE TEST: PASS');
