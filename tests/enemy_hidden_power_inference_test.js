'use strict';

const assert = require('node:assert/strict');
const {Dex} = require('pokemon-showdown');
const {predictDamage} = require('../src/damage');
const {hiddenPower} = require('../src/enemy_hidden_power');
const {generateHiddenPowerRange} = require('../src/enemy_hidden_power_range');
const {adaptBuildCandidate} = require('../src/enemy_build_adapter');
const {updateBuildsFromDamage} = require('../src/enemy_damage_inference');

const species = 'Zapdos';
const stats = Dex.mod('gen4').species.get(species).baseStats;

const own = {
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    evs:{}
};

const builds = ['Ice','Grass'].flatMap(type =>
    generateHiddenPowerRange(stats,type,{stage:0})
        .map(b => ({
            ...adaptBuildCandidate(
                b,
                {species,hp:{percent:100}},
                'Pressure'
            ),
            probability:b.probability*0.5
        }))
);

const truth = builds.find(b =>
    hiddenPower(b.config.ivs).type==='Ice' &&
    hiddenPower(b.config.ivs).power===68
);

assert.ok(truth);

const prediction = predictDamage({
    attacker:truth.config,
    defender:own,
    move:'Hidden Power Ice',
    moveOptions:{
        overrides:{basePower:68}
    }
});

const observedDamage = prediction.max;

assert.ok(observedDamage>0);

const options = {
    builds,
    own,
    enemyMove:'Hidden Power Ice',
    observedDamage,
    reliability:0.95,
    tolerance:0,
    resolveHiddenPower:true
};

const original = structuredClone(builds);
const result = updateBuildsFromDamage(options);

assert.equal(result.contradiction,false);
assert.equal(result.builds.length,builds.length);

let maxError=0;
let compatibleCount=0;
let incompatibleCount=0;

const expected = builds.map(b=>{
    const hp=hiddenPower(b.config.ivs);

    if(hp.type!=='Ice'){
        incompatibleCount++;
        return {id:b.candidateId,weight:0};
    }

    compatibleCount++;

    const reference=predictDamage({
        attacker:b.config,
        defender:own,
        move:'Hidden Power Ice',
        moveOptions:{
            overrides:{basePower:hp.power}
        }
    });

    const rate=reference.rolls.filter(
        d=>d===observedDamage
    ).length/reference.rolls.length;

    return {
        id:b.candidateId,
        weight:b.probability*(0.95*rate+0.05/16)
    };
});

const total=expected.reduce((s,b)=>s+b.weight,0);
const weights=new Map(
    expected.map(b=>[b.id,b.weight/total])
);

for(const b of result.builds){
    const error=Math.abs(
        b.probability-weights.get(b.candidateId)
    );

    maxError=Math.max(maxError,error);

    assert.ok(error<1e-12);

    if(hiddenPower(b.config.ivs).type!=='Ice'){
        assert.equal(b.probability,0);
    }
}

assert.ok(Math.abs(
    result.builds.reduce((s,b)=>s+b.probability,0)-1
)<1e-9);

const generic=updateBuildsFromDamage({
    ...options,
    enemyMove:'Hidden Power'
});

assert.equal(generic.contradiction,false);

assert.ok(generic.builds.every(
    b=>b.probability>0
));

const conflict=updateBuildsFromDamage({
    ...options,
    enemyMove:'Hidden Power Fire'
});

assert.equal(conflict.contradiction,true);
assert.equal(conflict.evidence,0);
assert.deepEqual(conflict.builds,original);

const ordinaryOptions={
    builds,
    own,
    enemyMove:'Thunderbolt',
    observedDamage:50
};

assert.deepEqual(
    updateBuildsFromDamage(ordinaryOptions),
    updateBuildsFromDamage({
        ...ordinaryOptions,
        resolveHiddenPower:true
    })
);

assert.deepEqual(builds,original);

console.table({
    Candidates:builds.length,
    Compatible:compatibleCount,
    Incompatible:incompatibleCount,
    ObservedDamage:observedDamage,
    MaximumPosteriorError:maxError
});

console.log('Candidate-specific power: PASS');
console.log('Known type filtering: PASS');
console.log('Unknown type inference: PASS');
console.log('Posterior reference comparison: PASS');
console.log('Probability conservation: PASS');
console.log('All incompatible contradiction: PASS');
console.log('Ordinary move compatibility: PASS');
console.log('Input immutability: PASS');
