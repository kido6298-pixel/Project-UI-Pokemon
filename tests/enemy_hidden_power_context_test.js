'use strict';

const assert=require('node:assert/strict');
const {AdaptiveHiddenPowerBelief}=require('../src/enemy_hidden_power_adaptive');
const {EnemyBelief}=require('../src/enemy_belief');
const {estimateHiddenPowerAwareBuilds}=require('../src/enemy_hidden_power_estimator');
const {predictDamage}=require('../src/damage');

const observed={
    species:'Bronzong',
    ability:'Levitate',
    item:'Leftovers',
    moves:['Gyro Ball','Hidden Power Fire'],
    status:'',
    boosts:{},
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

const truth=estimateHiddenPowerAwareBuilds(
    observed
).find(b=>b.displayName==='Slow Physical');

assert.ok(truth);

const adaptive=new AdaptiveHiddenPowerBelief();

const reference=new EnemyBelief({
    buildEstimator:estimateHiddenPowerAwareBuilds
});

const engines=[adaptive,reference];

function distribution(result){
    return result.builds.map(
        b=>[b.candidateId,b.probability]
    ).sort((a,b)=>a[0].localeCompare(b[0]));
}

function compare(label){
    const actual=adaptive.get('enemy');
    const expected=reference.get('enemy');

    assert.deepEqual(
        distribution(actual),
        distribution(expected)
    );

    assert.equal(
        actual.evidenceCount,
        expected.evidenceCount
    );

    assert.equal(actual.contradictions,0);
    assert.equal(actual.explorationStage,0);

    console.log(label+': PASS');
}

function addDamage(config,id){
    const prediction=predictDamage({
        attacker:config,
        defender:own,
        move:'Gyro Ball'
    });

    assert.ok(prediction.max>0);

    for(const belief of engines){
        assert.equal(
            belief.addEvidence('enemy','damage',{
                own,
                enemyMove:'Gyro Ball',
                observedDamage:prediction.max,
                reliability:0.95,
                tolerance:0
            },id),
            true
        );
    }
}

for(const belief of engines){
    belief.update('enemy',observed);
}

addDamage(truth.config,'damage-1');
compare('Initial damage');

const initial=distribution(adaptive.get('enemy'));

for(const belief of engines){
    belief.update('enemy',{status:'brn'});
}

compare('Burn transition');

assert.deepEqual(
    distribution(adaptive.get('enemy')),
    initial
);

addDamage({
    ...truth.config,
    status:'brn'
},'damage-2');

compare('Damage after burn');

for(const belief of engines){
    belief.update('enemy',{
        boosts:{atk:2}
    });
}

compare('Attack boost transition');

addDamage({
    ...truth.config,
    status:'brn',
    boosts:{atk:2}
},'damage-3');

compare('Damage after attack boost');

for(const belief of engines){
    belief.update('enemy',{
        status:'',
        boosts:{},
        item:''
    });
}

compare('Status boost and item reset');

const result=adaptive.get('enemy');

assert.equal(result.evidenceCount,3);

assert.ok(result.builds.every(
    b=>b.config.status==='' &&
       b.config.item==='' &&
       Object.keys(b.config.boosts).length===0
));

assert.ok(Math.abs(
    result.builds.reduce(
        (s,b)=>s+b.probability,0
    )-1
)<1e-9);

console.log('Historical context preservation: PASS');
console.log('Current context restoration: PASS');
console.log('Probability conservation: PASS');
console.log('ADAPTIVE CONTEXT TEST: PASS');
