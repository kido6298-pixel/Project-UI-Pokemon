'use strict';

const assert=require('node:assert/strict');
const {EnemyBelief}=require('../src/enemy_belief');

const {
    AdaptiveHiddenPowerBelief
}=require('../src/enemy_hidden_power_adaptive');

const {
    estimateHiddenPowerAwareBuilds
}=require('../src/enemy_hidden_power_estimator');

const {predictDamage}=require('../src/damage');

const observed={
    species:'Heatran',
    ability:'Flash Fire',
    item:'Leftovers',
    moves:['Eruption','Hidden Power Grass'],
    hp:{percent:100},
    status:'',
    boosts:{}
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
)[0];

function calculate(percent){
    return predictDamage({
        attacker:{
            ...truth.config,
            curHP:Math.ceil(
                truth.maxHP*percent/100
            )
        },
        defender:own,
        move:'Eruption'
    }).max;
}

const fullDamage=calculate(100);
const lowDamage=calculate(25);

assert.ok(fullDamage>lowDamage);

let maxError=0;

function compare(a,b){
    assert.equal(a.contradictions,b.contradictions);
    assert.equal(a.evidenceCount,b.evidenceCount);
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
            (s,b)=>s+b.probability,0
        )-1
    )<1e-9);
}

function add(belief,damage,id){
    assert.equal(
        belief.addEvidence('enemy','damage',{
            own,
            enemyMove:'Eruption',
            observedDamage:damage
        },id),
        true
    );
}

function checkHP(result,percent){
    for(const b of result.builds){
        assert.equal(
            b.config.curHP,
            Math.ceil(b.maxHP*percent/100)
        );
    }
}

function run(belief,label){
    belief.update('enemy',observed);

    add(belief,fullDamage,'full-hp');

    const full=belief.get('enemy');

    assert.equal(full.contradictions,0);

    belief.update('enemy',{
        hp:{percent:25}
    });

    const low=belief.get('enemy');

    compare(full,low);
    checkHP(low,25);

    add(belief,lowDamage,'low-hp');

    const second=belief.get('enemy');

    assert.equal(second.contradictions,0);
    assert.equal(second.evidenceCount,2);

    belief.update('enemy',{
        hp:{percent:75}
    });

    const recovered=belief.get('enemy');

    compare(second,recovered);
    checkHP(recovered,75);

    console.log(label+': PASS');

    return recovered;
}

const direct=run(
    new EnemyBelief({
        buildEstimator:estimateHiddenPowerAwareBuilds
    }),
    'Direct historical HP replay'
);

const adaptive=run(
    new AdaptiveHiddenPowerBelief(),
    'Adaptive historical HP replay'
);

const compressed=run(
    new AdaptiveHiddenPowerBelief({
        compressionEnabled:true
    }),
    'Compression enabled historical HP replay'
);

compare(direct,adaptive);
compare(direct,compressed);

assert.equal(adaptive.explorationStage,0);
assert.equal(compressed.explorationStage,0);

console.log('Full HP damage:',fullDamage);
console.log('Low HP damage:',lowDamage);
console.log('Maximum posterior error:',maxError);
console.log('HP dependent damage: PASS');
console.log('Historical probability preservation: PASS');
console.log('Current HP restoration: PASS');
console.log('Multiple HP contexts: PASS');
console.log('Probability conservation: PASS');
console.log('Direct and adaptive equivalence: PASS');
console.log('HISTORICAL HP TEST: PASS');
