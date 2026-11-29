'use strict';

const assert=require('node:assert/strict');

const {
    updateCompressedInference
}=require('../src/enemy_compressed_inference');

const {
    estimateHiddenPowerAwareBuilds
}=require('../src/enemy_hidden_power_estimator');

const {
    getCandidateId
}=require('../src/enemy_candidate_identity');

const {
    updateBuildsFromDamage
}=require('../src/enemy_damage_inference');

const {
    updateBuildsFromDealtDamage
}=require('../src/enemy_defense_inference');

const {
    updateBuildsFromOrder
}=require('../src/enemy_order_inference');

const observed={
    species:'Zapdos',
    ability:'Pressure',
    item:'Leftovers',
    moves:['Hidden Power Ice'],
    hp:{percent:100}
};

const own={
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    item:'',
    evs:{}
};

const builds=estimateHiddenPowerAwareBuilds(
    observed
).map(b=>({
    ...b,
    candidateId:getCandidateId(b)
}));

const snapshot=structuredClone(builds);

const damage={
    own,
    enemyMove:'Hidden Power Ice',
    observedDamage:39,
    resolveHiddenPower:true,
    reliability:0.95
};

let maxError=0;

function compare(actual,expected){
    assert.equal(
        actual.contradiction,
        expected.contradiction
    );

    assert.equal(
        actual.builds.length,
        expected.builds.length
    );

    const probabilities=new Map(
        expected.builds.map(b=>[
            b.candidateId,b.probability
        ])
    );

    for(const b of actual.builds){
        assert.ok(probabilities.has(b.candidateId));

        const error=Math.abs(
            b.probability-
            probabilities.get(b.candidateId)
        );

        maxError=Math.max(maxError,error);
        assert.ok(error<1e-12);
    }

    assert.ok(Math.abs(
        actual.builds.reduce(
            (s,b)=>s+b.probability,0
        )-1
    )<1e-9);
}

const compressed=updateCompressedInference({
    type:'damage',
    builds,
    options:damage
});

assert.equal(compressed.compression.applied,true);

assert.ok(
    compressed.compression.evaluatedCount<
    builds.length
);

compare(
    compressed,
    updateBuildsFromDamage({
        ...damage,builds
    })
);

console.log('Compressed damage inference: PASS');

const incoming={
    own,
    ownMove:'Crunch',
    before:100,
    after:75,
    reliability:0.95
};

const defense=updateCompressedInference({
    type:'dealtDamage',
    builds,
    options:incoming
});

assert.equal(defense.compression.applied,true);

compare(
    defense,
    updateBuildsFromDealtDamage({
        ...incoming,builds
    })
);

console.log('Compressed defense inference: PASS');

const order={
    own,
    ownFirst:true,
    reliability:0.98
};

const speed=updateCompressedInference({
    type:'order',
    builds,
    options:order
});

assert.equal(speed.compression.applied,false);

assert.equal(
    speed.compression.reason,
    'order-direct'
);

compare(
    speed,
    updateBuildsFromOrder({
        ...order,builds
    })
);

console.log('Direct order inference: PASS');

const disabled=updateCompressedInference({
    type:'damage',
    builds,
    options:damage,
    enabled:false
});

assert.equal(disabled.compression.applied,false);

compare(
    disabled,
    updateBuildsFromDamage({
        ...damage,builds
    })
);

console.log('Compression disable switch: PASS');

const small=updateCompressedInference({
    type:'damage',
    builds,
    options:damage,
    minimumCandidates:builds.length+1
});

assert.equal(
    small.compression.reason,
    'small-candidate-set'
);

console.log('Small candidate fallback: PASS');

const impossible=updateCompressedInference({
    type:'damage',
    builds,
    options:{
        ...damage,
        observedDamage:999
    }
});

assert.equal(impossible.contradiction,true);

compare(
    impossible,
    updateBuildsFromDamage({
        ...damage,
        observedDamage:999,
        builds
    })
);

console.log('Contradiction preservation: PASS');

assert.throws(
    ()=>updateCompressedInference({
        type:'invalid',
        builds
    })
);

assert.throws(
    ()=>updateCompressedInference({
        type:'damage',
        builds,
        minimumCandidates:0
    })
);

assert.deepEqual(builds,snapshot);

console.log('Invalid input rejection: PASS');
console.log('Input immutability: PASS');
console.log('Maximum posterior error:',maxError);

console.log(
    'Evaluated candidates:',
    compressed.compression.originalCount,
    '->',
    compressed.compression.evaluatedCount
);

console.log('COMPRESSED INFERENCE MODULE: PASS');
