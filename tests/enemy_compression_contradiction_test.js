'use strict';

const assert=require('node:assert/strict');

const {
    estimateHiddenPowerAwareBuilds
}=require('../src/enemy_hidden_power_estimator');

const {
    updateCompressedInference
}=require('../src/enemy_compressed_inference');

const builds=estimateHiddenPowerAwareBuilds({
    species:'Zapdos',
    ability:'Pressure',
    item:'Leftovers',
    moves:['Hidden Power Ice'],
    hp:100
});

const own={
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    item:'',
    evs:{}
};

const snapshot=structuredClone(builds);

for(const move of [
    'Hidden Power Ice',
    'Hidden Power Fire'
]){
    const options={
        own,
        enemyMove:move,
        observedDamage:999,
        resolveHiddenPower:true
    };

    const direct=updateCompressedInference({
        type:'damage',
        builds,
        options,
        enabled:false
    });

    const compressed=updateCompressedInference({
        type:'damage',
        builds,
        options,
        enabled:true
    });

    assert.equal(direct.contradiction,true);

    assert.equal(
        compressed.compression.reason,
        'contradiction-direct'
    );

    assert.equal(
        compressed.compression.applied,false
    );

    const {
        compression:a,
        ...expected
    }=direct;

    const {
        compression:b,
        ...actual
    }=compressed;

    assert.deepEqual(actual,expected);

    console.log(move+': EXACT MATCH');
}

assert.deepEqual(builds,snapshot);

console.log('Contradiction diagnostics: PASS');
console.log('Input immutability: PASS');
console.log('CONTRADICTION FALLBACK TEST: PASS');
