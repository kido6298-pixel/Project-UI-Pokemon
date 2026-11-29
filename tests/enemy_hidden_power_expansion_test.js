'use strict';

const assert=require('node:assert/strict');
const {
    AdaptiveHiddenPowerBelief
}=require('../src/enemy_hidden_power_adaptive');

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

function create(){
    const belief=new AdaptiveHiddenPowerBelief();
    belief.update('enemy',observed);
    return belief;
}

function add(belief,move,damage,id){
    assert.equal(
        belief.addEvidence('enemy','damage',{
            own,
            enemyMove:move,
            observedDamage:damage,
            reliability:0.95,
            tolerance:0
        },id),
        true
    );
    return belief.get('enemy');
}

const ordinary=create();

const ordinaryConflict=add(
    ordinary,'Thunderbolt',999,'ordinary-1'
);

assert.equal(ordinaryConflict.explorationStage,0);
assert.equal(ordinaryConflict.contradictions,1);

assert.deepEqual(
    ordinaryConflict.contradictionDetails,
    [{
        type:'damage',
        eventId:'ordinary-1',
        enemyMove:'Thunderbolt',
        ownMove:null
    }]
);

console.log('Ordinary contradiction without expansion: PASS');

const mixed=add(
    ordinary,'Hidden Power Ice',25,'hp-1'
);

assert.equal(mixed.explorationStage,1);
assert.equal(mixed.contradictions,1);
assert.equal(mixed.evidenceCount,2);

assert.deepEqual(
    mixed.contradictionDetails,
    ordinaryConflict.contradictionDetails
);

console.log('Selective expansion with existing contradiction: PASS');

const expanded=add(
    ordinary,'Hidden Power Ice',12,'hp-2'
);

assert.equal(expanded.explorationStage,2);
assert.equal(expanded.contradictions,1);
assert.equal(expanded.evidenceCount,3);

console.log('Full exploration when required: PASS');

const impossible=create();

const conflict=add(
    impossible,'Hidden Power Ice',48,'hp-3'
);

assert.equal(conflict.explorationStage,2);
assert.equal(conflict.contradictions,1);

assert.equal(
    conflict.contradictionDetails[0].eventId,
    'hp-3'
);

assert.equal(
    conflict.contradictionDetails[0].enemyMove,
    'Hidden Power Ice'
);

console.log('Unresolved Hidden Power contradiction: PASS');

for(const result of [
    ordinaryConflict,mixed,expanded,conflict
]){
    assert.ok(Math.abs(
        result.builds.reduce(
            (s,b)=>s+b.probability,0
        )-1
    )<1e-9);
}

const snapshot=ordinary.get('enemy');

expanded.contradictionDetails.length=0;

assert.deepEqual(
    ordinary.get('enemy'),
    snapshot
);

console.log('Probability conservation: PASS');
console.log('Diagnostic state isolation: PASS');
console.log('SELECTIVE EXPANSION TEST: PASS');
