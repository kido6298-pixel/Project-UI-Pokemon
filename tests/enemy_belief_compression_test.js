'use strict';

const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');

const {EnemyBelief}=require('../src/enemy_belief');

const {
    estimateHiddenPowerAwareBuilds
}=require('../src/enemy_hidden_power_estimator');

const observed={
    species:'Zapdos',
    ability:'Pressure',
    item:'Leftovers',
    moves:['Hidden Power Ice','Thunderbolt'],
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

let maxError=0;

function compare(a,b){
    assert.equal(a.evidenceCount,b.evidenceCount);
    assert.equal(a.contradictions,b.contradictions);

    assert.deepEqual(
        a.contradictionDetails,
        b.contradictionDetails
    );

    assert.equal(a.builds.length,b.builds.length);

    const expected=new Map(
        b.builds.map(x=>[
            x.candidateId,x.probability
        ])
    );

    for(const x of a.builds){
        assert.ok(expected.has(x.candidateId));

        const error=Math.abs(
            x.probability-
            expected.get(x.candidateId)
        );

        maxError=Math.max(maxError,error);

        assert.ok(error<1e-12);
    }

    assert.ok(Math.abs(
        a.builds.reduce(
            (s,x)=>s+x.probability,0
        )-1
    )<1e-9);
}

function run(stage,enabled){
    const belief=new EnemyBelief({
        buildEstimator:o=>
            estimateHiddenPowerAwareBuilds(o,{stage}),
        compressionEnabled:enabled
    });

    const results=[];
    const start=performance.now();

    belief.update('enemy',observed);

    belief.addEvidence('enemy','damage',{
        own,
        enemyMove:'Hidden Power Ice',
        observedDamage:39,
        resolveHiddenPower:true
    },'hp-1');

    results.push(belief.get('enemy'));

    belief.addEvidence('enemy','order',{
        own,
        ownFirst:true
    },'order-1');

    results.push(belief.get('enemy'));

    belief.addEvidence('enemy','damage',{
        own,
        enemyMove:'Thunderbolt',
        observedDamage:999
    },'ordinary-1');

    results.push(belief.get('enemy'));

    belief.update('enemy',{
        hp:{percent:60},
        status:'par'
    });

    results.push(belief.get('enemy'));

    belief.addEvidence('enemy','damage',{
        own,
        enemyMove:'Hidden Power Ice',
        observedDamage:999,
        resolveHiddenPower:true
    },'hp-2');

    results.push(belief.get('enemy'));

    const before=belief.get('enemy');

    assert.throws(
        ()=>belief.addEvidence('enemy','damage',{
            own,
            enemyMove:'Hidden Power Ice',
            observedDamage:-1,
            resolveHiddenPower:true
        },'invalid')
    );

    assert.deepEqual(
        belief.get('enemy'),before
    );

    return {
        results,
        elapsed:performance.now()-start
    };
}

for(const stage of [0,1,2]){
    const direct=run(stage,false);
    const compressed=run(stage,true);

    for(let i=0;i<direct.results.length;i++){
        compare(
            compressed.results[i],
            direct.results[i]
        );
    }

    console.log(
        'Stage '+stage+
        ': candidates='+
        direct.results[0].builds.length+
        ', direct='+direct.elapsed.toFixed(3)+'ms'+
        ', compressed='+
        compressed.elapsed.toFixed(3)+'ms'
    );
}

const defaultBelief=new EnemyBelief();

assert.equal(
    defaultBelief.compressionEnabled,
    false
);

const probe=new EnemyBelief({
    compressionEnabled:true
});

const builds=estimateHiddenPowerAwareBuilds(observed);

const options={
    own,
    enemyMove:'Hidden Power Ice',
    observedDamage:39,
    resolveHiddenPower:true
};

const eligible=probe.evaluateEvidence({
    type:'damage',options
},builds);

assert.equal(
    eligible.compression?.applied,true
);

for(const patch of [
    {enemyMove:'Thunderbolt'},
    {resolveHiddenPower:false},
    {field:{weather:'Rain'}},
    {moveOptions:{isCrit:true}}
]){
    const result=probe.evaluateEvidence({
        type:'damage',
        options:{...options,...patch}
    },builds);

    assert.equal(result.compression,undefined);
}

const paralyzed=builds.map(b=>({
    ...b,
    config:{...b.config,status:'par'}
}));

assert.equal(
    probe.evaluateEvidence({
        type:'damage',options
    },paralyzed).compression,
    undefined
);

console.log('Maximum posterior error:',maxError);
console.log('Integrated posterior equivalence: PASS');
console.log('Compression execution verified: PASS');
console.log('Historical evidence replay: PASS');
console.log('Unsupported condition fallback: PASS');
console.log('Contradiction preservation: PASS');
console.log('Transactional rollback: PASS');
console.log('Default behavior preservation: PASS');
console.log('ENEMY BELIEF COMPRESSION TEST: PASS');
