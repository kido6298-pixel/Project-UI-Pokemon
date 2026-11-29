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
    hp:{percent:100}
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

let maxError=0;
let checked=0;

for(const scenario of [
    {
        type:'damage',
        options:{
            own,
            enemyMove:'Hidden Power Ice',
            observedDamage:39,
            resolveHiddenPower:true
        }
    },
    {
        type:'dealtDamage',
        options:{
            own,
            ownMove:'Crunch',
            before:100,
            after:75
        }
    },
    {
        type:'damage',
        options:{
            own,
            enemyMove:'Hidden Power Fire',
            observedDamage:39,
            resolveHiddenPower:true
        }
    }
]){
    const direct=updateCompressedInference({
        ...scenario,
        builds,
        enabled:false
    });

    const compressed=updateCompressedInference({
        ...scenario,
        builds,
        enabled:true
    });

    assert.equal(
        compressed.compression.applied,
        !direct.contradiction
    );

    assert.equal(
        direct.contradiction,
        compressed.contradiction
    );

    assert.ok(Math.abs(
        direct.evidence-compressed.evidence
    )<1e-12);

    const expected=new Map(
        direct.builds.map(b=>[
            b.candidateId,b
        ])
    );

    for(const actual of compressed.builds){
        const ref=expected.get(actual.candidateId);

        assert.ok(ref);

        const error=Math.abs(
            actual.probability-ref.probability
        );

        maxError=Math.max(maxError,error);

        assert.ok(error<1e-12);

        assert.deepEqual(actual.config,ref.config);
        assert.deepEqual(actual.stats,ref.stats);

        for(const field of [
            'previousProbability',
            'predictedMin',
            'predictedMax',
            'matches',
            'matchRate',
            'likelihood',
            'typeCompatible'
        ]){
            if(typeof ref[field]==='number'){
                assert.ok(
                    Math.abs(
                        actual[field]-ref[field]
                    )<1e-12,
                    field
                );
            }else{
                assert.equal(
                    actual[field],ref[field],field
                );
            }
        }

        checked++;
    }

    console.log(
        scenario.type+
        ' / contradiction='+direct.contradiction+
        ': PASS'
    );
}

assert.deepEqual(builds,snapshot);

console.log('Candidates checked:',checked);
console.log('Maximum posterior error:',maxError);
console.log('Diagnostic equivalence: PASS');
console.log('Individual prior preservation: PASS');
console.log('Candidate identity preservation: PASS');
console.log('Input immutability: PASS');
console.log('COMPRESSION DIAGNOSTICS TEST: PASS');
