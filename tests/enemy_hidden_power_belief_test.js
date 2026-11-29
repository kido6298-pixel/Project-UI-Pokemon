'use strict';

const assert = require('node:assert/strict');
const {performance} = require('node:perf_hooks');

const {EnemyBelief} = require('../src/enemy_belief');
const {
    estimateHiddenPowerAwareBuilds
} = require('../src/enemy_hidden_power_estimator');

const {hiddenPower} = require('../src/enemy_hidden_power');
const {predictDamage} = require('../src/damage');

const base = {
    species:'Zapdos',
    ability:'Pressure',
    item:'Leftovers',
    moves:['Thunderbolt','Roost'],
    hp:{percent:100}
};

const own = {
    species:'Garchomp',
    level:50,
    nature:'Hardy',
    ability:'Sand Veil',
    item:'',
    ivs:{hp:31,atk:31,def:31,spa:31,spd:31,spe:31},
    evs:{},
    status:'',
    boosts:{}
};

const defender = {
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    item:'',
    evs:{}
};

const finalObserved = {
    ...base,
    moves:[
        ...base.moves,
        'Hidden Power',
        'Hidden Power Ice'
    ]
};

const truth = estimateHiddenPowerAwareBuilds(
    finalObserved
).find(b =>
    hiddenPower(b.config.ivs).power===68 &&
    b.stats.spe<122
);

assert.ok(truth,'Missing truth candidate');

const order = {
    own,
    ownFirst:true,
    ownPriority:0,
    enemyPriority:0,
    trickRoom:false,
    reliability:0.98
};

const damage = {
    own:defender,
    enemyMove:'Thunderbolt',
    observedDamage:predictDamage({
        attacker:truth.config,
        defender,
        move:'Thunderbolt'
    }).max,
    reliability:0.95,
    tolerance:0
};

const hpDamage = {
    own:defender,
    enemyMove:'Hidden Power',
    observedDamage:predictDamage({
        attacker:truth.config,
        defender,
        move:'Hidden Power Ice',
        moveOptions:{
            overrides:{basePower:68}
        }
    }).max,
    reliability:0.95,
    tolerance:0,
    resolveHiddenPower:true
};

function createBelief(){
    return new EnemyBelief({
        buildEstimator:estimateHiddenPowerAwareBuilds
    });
}

function validate(result,count){
    assert.equal(result.evidenceCount,count);

    assert.equal(
        new Set(result.builds.map(b=>b.candidateId)).size,
        result.builds.length
    );

    assert.ok(result.builds.every(
        b=>Number.isFinite(b.probability)&&
           b.probability>=0
    ));

    assert.ok(Math.abs(
        result.builds.reduce((s,b)=>s+b.probability,0)-1
    )<1e-9);
}

function distribution(result){
    return result.builds.map(
        b=>[b.candidateId,b.probability]
    ).sort((a,b)=>a[0].localeCompare(b[0]));
}

function report(label,result,start){
    console.log(
        label+
        ': candidates='+result.builds.length+
        ', evidence='+result.evidenceCount+
        ', contradictions='+result.contradictions+
        ', ms='+(performance.now()-start).toFixed(3)
    );
}

const belief=createBelief();

let start=performance.now();
belief.update('enemy',base);
report('Initial',belief.get('enemy'),start);

start=performance.now();

assert.equal(
    belief.addEvidence('enemy','order',order,'order-1'),
    true
);

assert.equal(
    belief.addEvidence('enemy','damage',damage,'damage-1'),
    true
);

const before=belief.get('enemy');
validate(before,2);
report('Before Hidden Power',before,start);

start=performance.now();

const unknown=belief.update('enemy',{
    moves:['Hidden Power']
});

validate(unknown,2);

assert.equal(
    new Set(unknown.builds.map(
        b=>hiddenPower(b.config.ivs).type
    )).size,
    16
);

report('Unknown type',unknown,start);

start=performance.now();

assert.equal(
    belief.addEvidence(
        'enemy','damage',hpDamage,'hp-damage-1'
    ),
    true
);

const inferred=belief.get('enemy');
validate(inferred,3);
report('Hidden Power damage',inferred,start);

start=performance.now();

const known=belief.update('enemy',{
    moves:['Hidden Power Ice']
});

validate(known,3);

assert.ok(known.builds.every(
    b=>hiddenPower(b.config.ivs).type==='Ice'
));

assert.equal(known.contradictions,0);

report('Known type',known,start);

// Independent reconstruction from final observations.
const reference=createBelief();

reference.update('enemy',finalObserved);

reference.addEvidence(
    'enemy','order',order,'order-1'
);

reference.addEvidence(
    'enemy','damage',damage,'damage-1'
);

reference.addEvidence(
    'enemy','damage',hpDamage,'hp-damage-1'
);

const expected=reference.get('enemy');

validate(expected,3);

const actualDist=distribution(known);
const expectedDist=distribution(expected);

assert.equal(actualDist.length,expectedDist.length);

let maxError=0;

for(let i=0;i<actualDist.length;i++){
    assert.equal(actualDist[i][0],expectedDist[i][0]);

    const error=Math.abs(
        actualDist[i][1]-expectedDist[i][1]
    );

    maxError=Math.max(maxError,error);
    assert.ok(error<1e-12);
}

assert.equal(
    belief.addEvidence(
        'enemy','damage',hpDamage,'hp-damage-1'
    ),
    false
);

assert.deepEqual(belief.get('enemy'),known);

start=performance.now();

const refreshed=belief.update('enemy',{
    hp:{percent:60}
});

validate(refreshed,3);

assert.deepEqual(
    distribution(refreshed),
    distribution(known)
);

report('HP refresh',refreshed,start);

console.log('Maximum posterior error:',maxError);

console.log('Historical order replay: PASS');
console.log('Historical damage replay: PASS');
console.log('Hidden Power evidence replay: PASS');
console.log('Unknown to known type transition: PASS');
console.log('Independent reconstruction: PASS');
console.log('Duplicate evidence rejection: PASS');
console.log('HP refresh preservation: PASS');
console.log('HIDDEN POWER BELIEF INTEGRATION: PASS');
