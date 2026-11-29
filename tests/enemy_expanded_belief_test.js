const assert = require('node:assert/strict');
const {EnemyBelief} = require('../src/enemy_belief');
const {estimateExpandedBuilds} = require('../src/enemy_expanded_builds');

const observed = {
    species: 'Bronzong',
    ability: 'Levitate',
    item: 'Leftovers',
    moves: ['Gyro Ball', 'Trick Room'],
    hp: {percent:100}
};

const own = {
    species: 'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Thick Fat',
    item:'',
    ivs:{hp:31,atk:31,def:31,spa:31,spd:31,spe:31},
    evs:{},
    status:'',
    boosts:{}
};

function createBelief(){
    const belief = new EnemyBelief({
        buildEstimator:estimateExpandedBuilds
    });

    belief.update('enemy',observed);
    return belief;
}

function slowMass(result){
    return result.builds
        .filter(b=>b.stats.spe<50)
        .reduce((s,b)=>s+b.probability,0);
}

function validate(result){
    const ids=result.builds.map(b=>b.candidateId);

    assert.equal(new Set(ids).size,ids.length);

    assert.ok(result.builds.every(
        b=>Number.isFinite(b.probability)&&b.probability>=0
    ));

    assert.ok(Math.abs(
        result.builds.reduce((s,b)=>s+b.probability,0)-1
    )<1e-9);
}

function probabilities(result){
    return result.builds
        .map(b=>[b.candidateId,b.probability])
        .sort((a,b)=>a[0].localeCompare(b[0]));
}

const belief=createBelief();
const initial=belief.get('enemy');

const order={
    own,
    ownFirst:true,
    ownPriority:0,
    enemyPriority:0,
    trickRoom:false,
    reliability:0.98
};

assert.equal(
    belief.addEvidence('enemy','order',order,'turn-1'),
    true
);

const updated=belief.get('enemy');

validate(initial);
validate(updated);

assert.equal(updated.evidenceCount,1);
assert.ok(slowMass(updated)>slowMass(initial));

assert.equal(
    belief.addEvidence('enemy','order',order,'turn-1'),
    false
);

assert.deepEqual(belief.get('enemy'),updated);

belief.update('enemy',{
    hp:{percent:60}
});

const returned=belief.get('enemy');

validate(returned);
assert.equal(returned.evidenceCount,1);

assert.deepEqual(
    probabilities(returned),
    probabilities(updated)
);

assert.ok(returned.builds.every(
    b=>b.config.curHP===Math.ceil(b.maxHP*0.6)
));

const reversed=createBelief();

reversed.addEvidence('enemy','order',{
    ...order,
    ownFirst:false
},'turn-1');

const fast=reversed.get('enemy');
validate(fast);

assert.ok(slowMass(fast)<slowMass(initial));

const trickRoom=createBelief();

trickRoom.addEvidence('enemy','order',{
    ...order,
    ownFirst:false,
    trickRoom:true
},'turn-1');

const trick=trickRoom.get('enemy');
validate(trick);

assert.deepEqual(
    probabilities(trick),
    probabilities(updated)
);

console.table([
    ['Initial',initial],
    ['Snorlax first',updated],
    ['Bronzong first',fast],
    ['Trick Room Bronzong first',trick],
    ['Return at 60% HP',returned]
].map(([name,r])=>({
    Scenario:name,
    Candidates:r.builds.length,
    SlowMass:slowMass(r).toFixed(8),
    Evidence:r.evidenceCount,
    Contradictions:r.contradictions
})));

console.log('Expanded posterior update: PASS');
console.log('Duplicate evidence rejection: PASS');
console.log('Candidate identity preservation: PASS');
console.log('HP refresh: PASS');
console.log('Evidence replay: PASS');
console.log('Trick Room reversal: PASS');

console.log('ENEMY EXPANDED BELIEF TEST: PASS');
