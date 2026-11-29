'use strict';

const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');

const {
    estimateHiddenPowerAwareBuilds
}=require('../src/enemy_hidden_power_estimator');

const {getCandidateId}=require('../src/enemy_candidate_identity');

const {
    getEquivalenceKey,
    compressCandidates,
    restoreCandidates
}=require('../src/enemy_safe_compression');

const cases=[
    ['Garchomp','Sand Veil',['Earthquake'],0],
    ['Bronzong','Levitate',['Gyro Ball'],0],
    ['Bronzong','Levitate',['Hidden Power Fire'],0],
    ['Zapdos','Pressure',['Hidden Power Ice'],0],
    ['Zapdos','Pressure',['Hidden Power Ice'],1],
    ['Zapdos','Pressure',['Hidden Power Ice'],2],
    ['Zapdos','Pressure',['Hidden Power'],0],
    ['Heatran','Flash Fire',['Hidden Power Grass'],0]
];

let originalCount=0;
let compressedCount=0;
let maxError=0;

for(const [species,ability,moves,stage] of cases){
    const builds=estimateHiddenPowerAwareBuilds({
        species,
        ability,
        moves,
        hp:{percent:100}
    },{stage}).map(b=>({
        ...b,
        candidateId:getCandidateId(b)
    }));

    const original=structuredClone(builds);
    const start=performance.now();

    const groups=compressCandidates(builds);
    const restored=restoreCandidates(groups);

    assert.equal(restored.length,builds.length);

    const expected=new Map(
        builds.map(b=>[b.candidateId,b])
    );

    for(const b of restored){
        const prior=expected.get(b.candidateId);

        assert.ok(prior);

        const error=Math.abs(
            b.probability-prior.probability
        );

        maxError=Math.max(maxError,error);

        assert.ok(error<1e-12);

        assert.deepEqual(
            {...b,probability:0},
            {...prior,probability:0}
        );
    }

    assert.ok(Math.abs(
        groups.reduce((s,g)=>s+g.probability,0)-1
    )<1e-9);

    assert.deepEqual(builds,original);

    originalCount+=builds.length;
    compressedCount+=groups.length;

    console.log(
        species+
        ' / '+moves.join(',')+
        ' / Stage '+stage+
        ': '+builds.length+
        ' -> '+groups.length+
        ', reduction='+
        (100*(1-groups.length/builds.length)).toFixed(2)+'%'+
        ', ms='+(performance.now()-start).toFixed(3)
    );
}

const base=estimateHiddenPowerAwareBuilds({
    species:'Zapdos',
    ability:'Pressure',
    item:'Leftovers',
    moves:['Hidden Power Ice'],
    hp:{percent:100}
})[0];

const key=getEquivalenceKey(base);

for(const patch of [
    {item:'Choice Scarf'},
    {ability:'Static'},
    {status:'par'},
    {boosts:{spa:2}},
    {curHP:base.config.curHP-1}
]){
    const changed={
        ...base,
        config:{...base.config,...patch}
    };

    assert.notEqual(
        getEquivalenceKey(changed),
        key
    );
}

const changedIV=structuredClone(base);

changedIV.config.ivs.hp=
    changedIV.config.ivs.hp ^ 1;

assert.notEqual(
    getEquivalenceKey(changedIV),
    key
);

const zero={
    ...structuredClone(base),
    candidateId:'zero-mass-test',
    probability:0
};

assert.equal(
    restoreCandidates(
        compressCandidates([zero])
    )[0].probability,
    0
);

assert.ok(compressedCount<originalCount);

console.log('Original candidates:',originalCount);
console.log('Compressed candidates:',compressedCount);
console.log('Total reduction:',
    (100*(1-compressedCount/originalCount)).toFixed(2)+'%');
console.log('Maximum restoration error:',maxError);

console.log('Candidate preservation: PASS');
console.log('Probability restoration: PASS');
console.log('Ability and item separation: PASS');
console.log('Dynamic state separation: PASS');
console.log('Hidden Power separation: PASS');
console.log('Zero probability preservation: PASS');
console.log('Input immutability: PASS');
console.log('SAFE COMPRESSION TEST: PASS');
