'use strict';

const assert = require('node:assert/strict');
const {performance} = require('node:perf_hooks');

const {
    TYPES,
    detectHiddenPower,
    estimateHiddenPowerAwareBuilds
} = require('../src/enemy_hidden_power_estimator');

const {hiddenPower} = require('../src/enemy_hidden_power');
const {estimateExpandedBuilds} = require('../src/enemy_expanded_builds');
const {EnemyBelief} = require('../src/enemy_belief');

const base = {
    species:'Zapdos',
    ability:'Pressure',
    item:'Leftovers',
    hp:{percent:100}
};

function validate(builds) {
    assert.ok(builds.length>0);

    assert.equal(
        new Set(builds.map(b=>b.candidateId)).size,
        builds.length
    );

    assert.ok(builds.every(
        b=>Number.isFinite(b.probability) &&
           b.probability>=0
    ));

    assert.ok(Math.abs(
        builds.reduce((s,b)=>s+b.probability,0)-1
    )<1e-9);
}

const normal = {
    ...base,
    moves:['Thunderbolt','Roost']
};

assert.deepEqual(
    estimateHiddenPowerAwareBuilds(normal),
    estimateExpandedBuilds(normal)
);

assert.deepEqual(
    detectHiddenPower(['Hidden Power','Hidden Power Ice']),
    {detected:true,type:'Ice'}
);

assert.throws(
    ()=>detectHiddenPower([
        'Hidden Power Ice',
        'Hidden Power Grass'
    ]),
    /Conflicting/
);

const cases = [
    ['Zapdos Ice',{
        ...base,
        moves:['Thunderbolt','Hidden Power Ice']
    },'Ice'],

    ['Zapdos Grass',{
        ...base,
        moves:['Thunderbolt','Hidden Power Grass']
    },'Grass'],

    ['Bronzong Fire',{
        ...base,
        species:'Bronzong',
        ability:'Levitate',
        moves:['Gyro Ball','Hidden Power Fire']
    },'Fire'],

    ['Heatran Grass',{
        ...base,
        species:'Heatran',
        ability:'Flash Fire',
        moves:['Fire Blast','Hidden Power Grass']
    },'Grass'],

    ['Zapdos Unknown',{
        ...base,
        moves:['Thunderbolt','Hidden Power']
    },null]
];

for (const [name,observed,type] of cases) {
    const start=performance.now();

    const builds=estimateHiddenPowerAwareBuilds(observed);

    const elapsed=performance.now()-start;

    validate(builds);

    const types=new Set();

    for (const build of builds) {
        const hp=hiddenPower(build.config.ivs);

        types.add(hp.type);

        assert.ok(hp.power>=68&&hp.power<=70);

        assert.equal(
            build.config.ability,
            observed.ability
        );

        assert.equal(
            build.config.item,
            observed.item
        );

        if(type) assert.equal(hp.type,type);
    }

    if(!type){
        assert.deepEqual(
            [...types].sort(),
            [...TYPES].sort()
        );
    }

    console.log(
        name+
        ': candidates='+builds.length+
        ', types='+types.size+
        ', ms='+elapsed.toFixed(3)
    );
}

const belief = new EnemyBelief({
    buildEstimator:estimateHiddenPowerAwareBuilds
});

const initial = belief.update('enemy',normal);

const unknown = belief.update('enemy',{
    moves:['Hidden Power']
});

const known = belief.update('enemy',{
    moves:['Hidden Power Ice']
});

validate(initial.builds);
validate(unknown.builds);
validate(known.builds);

assert.ok(unknown.builds.length>known.builds.length);

assert.ok(known.builds.every(
    b=>hiddenPower(b.config.ivs).type==='Ice'
));

assert.equal(known.evidenceCount,0);

console.log('Normal candidate compatibility: PASS');
console.log('Known type generation: PASS');
console.log('Unknown type generation: PASS');
console.log('Ability and item preservation: PASS');
console.log('Probability conservation: PASS');
console.log('Conflicting type rejection: PASS');
console.log('EnemyBelief candidate transition: PASS');
console.log('ENEMY HIDDEN POWER ESTIMATOR TEST: PASS');
