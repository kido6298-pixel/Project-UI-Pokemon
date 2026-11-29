const assert = require('node:assert/strict');
const {getCandidateId} = require('../src/enemy_candidate_identity');
const {EnemyBelief} = require('../src/enemy_belief');
const {estimateExpandedBuilds} = require('../src/enemy_expanded_builds');

const a = {
    name:'Test',
    config:{
        species:'Bronzong',
        ivs:{atk:30,spe:0},
        evs:{hp:252,atk:252,def:4}
    }
};

const b = {
    name:'Test',
    config:{
        species:'Bronzong',
        ivs:{
            spe:0,spd:31,spa:31,
            def:31,atk:30,hp:31
        },
        evs:{
            spe:0,spd:0,spa:0,
            def:4,atk:252,hp:252
        }
    }
};

assert.equal(getCandidateId(a),getCandidateId(b));

const changed = structuredClone(b);
changed.config.ivs.spe=1;

assert.notEqual(
    getCandidateId(a),
    getCandidateId(changed)
);

const dynamic = structuredClone(a);
dynamic.config.curHP=10;
dynamic.config.status='brn';
dynamic.config.boosts={atk:2};

assert.equal(
    getCandidateId(a),
    getCandidateId(dynamic)
);

const belief = new EnemyBelief({
    buildEstimator:estimateExpandedBuilds
});

const result = belief.update('enemy',{
    species:'Bronzong',
    moves:['Gyro Ball','Trick Room']
});

const modern = result.builds.filter(
    b=>b.displayName
);

assert.ok(modern.length>0);

assert.ok(modern.every(
    b=>b.name===b.displayName &&
       b.name!==b.candidateId
));

assert.equal(
    new Set(result.builds.map(b=>b.candidateId)).size,
    result.builds.length
);

assert.ok(Math.abs(
    result.builds.reduce((s,b)=>s+b.probability,0)-1
)<1e-9);

console.log('Property order independence: PASS');
console.log('Default IV/EV normalization: PASS');
console.log('Different IV distinction: PASS');
console.log('Dynamic state independence: PASS');
console.log('Display name separation: PASS');
console.log('Candidate ID uniqueness: PASS');
console.log('Candidates:',result.builds.length);
