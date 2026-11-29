'use strict';

const assert=require('node:assert/strict');

const {
    estimateHiddenPowerAwareBuilds
}=require('../src/enemy_hidden_power_estimator');

const {
    updateBuildsFromDamage
}=require('../src/enemy_damage_inference');

const {
    updateCompressedInference
}=require('../src/enemy_compressed_inference');

const {
    resolveHiddenPowerMove
}=require('../src/enemy_hidden_power_move');

const {predictDamage}=require('../src/damage');

const own={
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    item:'',
    evs:{}
};

function generate(type){
    return estimateHiddenPowerAwareBuilds({
        species:'Zapdos',
        ability:'Pressure',
        item:'Leftovers',
        moves:['Hidden Power '+type],
        hp:{percent:100}
    });
}

const ice=generate('Ice');
const grass=generate('Grass');

const truth=ice[0];

const resolved=resolveHiddenPowerMove({
    attacker:truth.config,
    move:'Hidden Power Ice'
});

const damage=predictDamage({
    attacker:truth.config,
    defender:own,
    move:resolved.move,
    moveOptions:resolved.moveOptions
}).max;

const builds=[
    ...ice.map(b=>({...b,probability:0})),
    ...grass
];

const options={
    own,
    enemyMove:'Hidden Power Ice',
    observedDamage:damage,
    resolveHiddenPower:true
};

const snapshot=structuredClone(builds);

for(const enabled of [false,true]){
    const result=updateCompressedInference({
        type:'damage',
        builds,
        options,
        enabled
    });

    assert.equal(result.contradiction,true);

    assert.equal(
        result.builds.length,
        builds.length
    );

    assert.ok(Math.abs(
        result.builds.reduce(
            (s,b)=>s+b.probability,0
        )-1
    )<1e-9);

    const expected=new Map(
        builds.map(b=>[
            b.candidateId,b.probability
        ])
    );

    for(const b of result.builds){
        assert.ok(expected.has(b.candidateId));

        assert.ok(Math.abs(
            b.probability-
            expected.get(b.candidateId)
        )<1e-12);
    }

    console.log(
        'Zero mass type compatibility / compression='+
        enabled+': PASS'
    );
}

const normal=updateBuildsFromDamage({
    ...options,
    builds:ice
});

assert.equal(normal.contradiction,false);

const matching=normal.builds.filter(
    b=>b.matches>0
);

const nonmatching=normal.builds.filter(
    b=>b.matches===0
);

assert.ok(matching.length>0);
assert.ok(nonmatching.length>0);

const mass=nonmatching.reduce(
    (s,b)=>s+b.probability,0
);

const restricted=normal.builds.map(b=>({
    ...b,
    probability:b.matches>0
        ? 0
        : b.probability/mass
}));

const conflict=updateBuildsFromDamage({
    ...options,
    builds:restricted
});

assert.equal(conflict.contradiction,true);

assert.deepEqual(builds,snapshot);

console.log('Positive mass damage contradiction: PASS');
console.log('Valid damage observation: PASS');
console.log('Input immutability: PASS');
console.log('ZERO MASS INFERENCE TEST: PASS');
