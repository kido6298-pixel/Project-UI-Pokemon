const assert = require('node:assert/strict');
const {EnemyBelief} = require('../src/enemy_belief');
const {estimateExpandedBuilds} = require('../src/enemy_expanded_builds');

let fail = false;

const belief = new EnemyBelief({
    buildEstimator: observed => {
        if(fail) throw new Error('Injected failure');
        return estimateExpandedBuilds(observed);
    }
});

const observed = {
    species:'Bronzong',
    ability:'Levitate',
    item:'Leftovers',
    moves:['Gyro Ball','Trick Room'],
    hp:{percent:100}
};

const order = {
    own:{
        species:'Snorlax',
        level:50,
        nature:'Hardy',
        ability:'Thick Fat',
        item:'',
        evs:{},
        status:'',
        boosts:{}
    },
    ownFirst:true,
    ownPriority:0,
    enemyPriority:0,
    trickRoom:false,
    reliability:0.98
};

const initial = belief.update('enemy',observed);

fail = true;

assert.throws(
    ()=>belief.update('enemy',{hp:{percent:50}}),
    /Injected failure/
);

assert.deepEqual(belief.get('enemy'),initial);

assert.throws(
    ()=>belief.update('new-enemy',observed),
    /Injected failure/
);

assert.equal(belief.get('new-enemy'),null);

assert.throws(
    ()=>belief.addEvidence('enemy','order',order,'event-1'),
    /Injected failure/
);

assert.deepEqual(belief.get('enemy'),initial);

fail = false;

assert.equal(
    belief.addEvidence('enemy','order',order,'event-1'),
    true
);

const updated = belief.get('enemy');

assert.equal(updated.evidenceCount,1);

assert.equal(
    belief.addEvidence('enemy','order',order,'event-1'),
    false
);

assert.deepEqual(belief.get('enemy'),updated);

assert.throws(
    ()=>belief.addEvidence('enemy','invalid',{},'event-2'),
    /Unknown evidence type/
);

assert.deepEqual(belief.get('enemy'),updated);

assert.throws(
    ()=>belief.addEvidence('enemy','damage',{
        own:order.own,
        enemyMove:'Gyro Ball',
        observedDamage:-1
    },'event-3')
);

assert.deepEqual(belief.get('enemy'),updated);

belief.update('enemy',{hp:{percent:50}});

const refreshed=belief.get('enemy');

assert.equal(refreshed.evidenceCount,1);
assert.equal(refreshed.observed.hp.percent,50);

assert.ok(Math.abs(
    refreshed.builds.reduce((s,b)=>s+b.probability,0)-1
)<1e-9);

console.log('Observation rollback: PASS');
console.log('New record rollback: PASS');
console.log('Evidence rollback: PASS');
console.log('Retry after failure: PASS');
console.log('Duplicate evidence rejection: PASS');
console.log('Unknown evidence rejection: PASS');
console.log('Invalid damage rollback: PASS');
console.log('Recovery and probability conservation: PASS');
console.log('ENEMY BELIEF TRANSACTION TEST: PASS');
