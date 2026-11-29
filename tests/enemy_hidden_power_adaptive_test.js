'use strict';

const assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');

const {
    AdaptiveHiddenPowerBelief
}=require('../src/enemy_hidden_power_adaptive');

const {EnemyBelief}=require('../src/enemy_belief');

const {
    estimateHiddenPowerAwareBuilds
}=require('../src/enemy_hidden_power_estimator');

const observed={
    species:'Zapdos',
    ability:'Pressure',
    item:'Leftovers',
    moves:['Thunderbolt','Hidden Power Ice'],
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

function damageOptions(damage){
    return {
        own,
        enemyMove:'Hidden Power Ice',
        observedDamage:damage,
        reliability:0.95,
        tolerance:0
    };
}

function validate(result){
    assert.ok(result.builds.length>0);

    assert.ok(result.builds.every(
        b=>Number.isFinite(b.probability)&&
           b.probability>=0
    ));

    assert.ok(Math.abs(
        result.builds.reduce(
            (s,b)=>s+b.probability,0
        )-1
    )<1e-9);
}

function distribution(result){
    return result.builds.map(
        b=>[b.candidateId,b.probability]
    ).sort((a,b)=>a[0].localeCompare(b[0]));
}

const cases=[
    [26,0,0],
    [25,1,0],
    [12,2,0],
    [48,2,1]
];

for(const [damage,expectedStage,contradictions] of cases){
    const start=performance.now();

    const belief=new AdaptiveHiddenPowerBelief();

    belief.update('enemy',observed);

    assert.equal(
        belief.addEvidence(
            'enemy','damage',
            damageOptions(damage),'damage-1'
        ),
        true
    );

    const result=belief.get('enemy');

    validate(result);

    assert.equal(
        result.explorationStage,expectedStage
    );

    assert.equal(
        result.contradictions,contradictions
    );

    assert.equal(result.evidenceCount,1);

    assert.equal(
        belief.addEvidence(
            'enemy','damage',
            damageOptions(damage),'damage-1'
        ),
        false
    );

    assert.deepEqual(belief.get('enemy'),result);

    const refreshed=belief.update('enemy',{
        hp:{percent:60}
    });

    assert.equal(
        refreshed.explorationStage,expectedStage
    );

    assert.deepEqual(
        distribution(refreshed),
        distribution(result)
    );

    console.log(
        'Damage='+damage+
        ', stage='+result.explorationStage+
        ', candidates='+result.builds.length+
        ', contradictions='+result.contradictions+
        ', ms='+(performance.now()-start).toFixed(3)
    );
}

const belief=new AdaptiveHiddenPowerBelief();

belief.update('enemy',observed);

belief.addEvidence(
    'enemy','damage',
    damageOptions(26),'damage-1'
);

belief.addEvidence(
    'enemy','damage',
    damageOptions(25),'damage-2'
);

const expanded=belief.get('enemy');

assert.equal(expanded.explorationStage,1);
assert.equal(expanded.evidenceCount,2);
assert.equal(expanded.contradictions,0);

const reference=new EnemyBelief({
    buildEstimator:o=>
        estimateHiddenPowerAwareBuilds(o,{stage:1})
});

reference.update('enemy',observed);

for(const [damage,id] of [
    [26,'damage-1'],
    [25,'damage-2']
]){
    reference.addEvidence(
        'enemy','damage',{
            ...damageOptions(damage),
            resolveHiddenPower:true
        },id
    );
}

assert.deepEqual(
    distribution(expanded),
    distribution(reference.get('enemy'))
);

const before=belief.get('enemy');

assert.throws(
    ()=>belief.addEvidence(
        'enemy','damage',
        damageOptions(-1),'invalid'
    )
);

assert.deepEqual(belief.get('enemy'),before);

console.log('Stage 0 retention: PASS');
console.log('Stage 1 automatic expansion: PASS');
console.log('Stage 2 automatic expansion: PASS');
console.log('Unresolved contradiction: PASS');
console.log('Historical evidence replay: PASS');
console.log('Posterior reconstruction: PASS');
console.log('Stage persistence: PASS');
console.log('Duplicate evidence rejection: PASS');
console.log('Transactional rollback: PASS');

console.log('ADAPTIVE HIDDEN POWER BELIEF: PASS');
