const assert = require('node:assert/strict');
const {EnemyBelief} = require('../src/enemy_belief');
const {estimateExpandedBuilds} = require('../src/enemy_expanded_builds');
const {Pokemon,Move,Generations,calculate} = require('@smogon/calc');

const gen = Generations.get(4);

const observed = {
    species:'Bronzong',
    ability:'Levitate',
    item:'Leftovers',
    moves:['Psychic','Gyro Ball','Trick Room'],
    hp:{percent:100}
};

const own = {
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Thick Fat',
    item:'',
    ivs:{hp:31,atk:31,def:31,spa:31,spd:31,spe:31},
    evs:{},
    status:'',
    boosts:{}
};

const belief = new EnemyBelief({
    buildEstimator:estimateExpandedBuilds
});

const initial = belief.update('enemy',observed);

const truth = initial.builds.find(
    b=>b.displayName==='Slow Special'
);

assert.ok(truth,'Missing test candidate');

function pokemon(config){
    return new Pokemon(gen,config.species,config);
}

function rolls(attacker,defender,move){
    const result=calculate(
        gen,
        pokemon(attacker),
        pokemon(defender),
        new Move(gen,move)
    );

    assert.ok(Array.isArray(result.damage));
    assert.ok(result.damage.every(Number.isFinite));

    return result.damage;
}

function probability(result){
    return result.builds.find(
        b=>b.candidateId===truth.candidateId
    ).probability;
}

function validate(result,count){
    assert.equal(result.evidenceCount,count);
    assert.equal(result.contradictions,0);

    assert.equal(
        result.builds.length,
        initial.builds.length
    );

    assert.equal(
        new Set(result.builds.map(b=>b.candidateId)).size,
        result.builds.length
    );

    assert.ok(result.builds.every(
        b=>Number.isFinite(b.probability)&&b.probability>=0
    ));

    assert.ok(Math.abs(
        result.builds.reduce((s,b)=>s+b.probability,0)-1
    )<1e-9);
}

const incoming=rolls(truth.config,own,'Psychic');
const damage=Math.max(...incoming);

assert.ok(damage>0);

assert.equal(
    belief.addEvidence('enemy','damage',{
        own,
        enemyMove:'Psychic',
        observedDamage:damage,
        tolerance:0,
        reliability:0.95,
        field:{}
    },'damage-1'),
    true
);

const afterDamage=belief.get('enemy');
validate(afterDamage,1);

const outgoing=rolls(own,truth.config,'Crunch');
const dealt=Math.max(...outgoing);

assert.ok(dealt>0&&dealt<truth.maxHP);

const remaining=truth.maxHP-dealt;

const afterPercent=Math.min(
    99,
    Math.ceil(remaining*100/truth.maxHP)
);

assert.equal(
    belief.addEvidence('enemy','dealtDamage',{
        own,
        ownMove:'Crunch',
        before:100,
        after:afterPercent,
        reliability:0.95,
        field:{}
    },'damage-2'),
    true
);

const afterDefense=belief.get('enemy');
validate(afterDefense,2);

assert.equal(
    belief.addEvidence('enemy','order',{
        own,
        ownFirst:true,
        ownPriority:0,
        enemyPriority:0,
        trickRoom:false,
        reliability:0.98
    },'order-1'),
    true
);

const afterOrder=belief.get('enemy');
validate(afterOrder,3);

assert.ok(
    probability(afterOrder)>probability(initial),
    'Combined evidence did not improve true candidate probability'
);

belief.update('enemy',{
    hp:{percent:afterPercent}
});

const refreshed=belief.get('enemy');
validate(refreshed,3);

function distribution(result){
    return result.builds.map(
        b=>[b.candidateId,b.probability]
    ).sort((a,b)=>a[0].localeCompare(b[0]));
}

assert.deepEqual(
    distribution(refreshed),
    distribution(afterOrder)
);

console.log('Truth:',truth.displayName);
console.log('Incoming damage:',damage);
console.log('Outgoing damage:',dealt);
console.log('Displayed HP:',afterPercent);

console.table([
    ['Initial',initial],
    ['Incoming damage',afterDamage],
    ['Outgoing damage',afterDefense],
    ['Action order',afterOrder],
    ['HP refresh',refreshed]
].map(([name,r])=>({
    Scenario:name,
    Candidates:r.builds.length,
    TruthProbability:probability(r).toFixed(8),
    Evidence:r.evidenceCount,
    Contradictions:r.contradictions
})));

console.log('Expanded damage inference: PASS');
console.log('Expanded defense inference: PASS');
console.log('Combined evidence: PASS');
console.log('Probability conservation: PASS');
console.log('Historical evidence replay: PASS');

console.log('ENEMY EXPANDED DAMAGE TEST: PASS');
