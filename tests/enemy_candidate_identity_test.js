const assert = require('node:assert/strict');
const {getCandidateId} = require('../src/enemy_candidate_identity');

const base = {
    name: 'Slow Physical',
    config: {
        species: 'Bronzong',
        nature: 'Brave',
        ability: 'Levitate',
        ivs: {hp:31,atk:31,def:31,spa:31,spd:31,spe:2},
        evs: {hp:252,atk:252,def:4}
    }
};

const differentIV = structuredClone(base);
differentIV.config.ivs.atk = 30;

const differentEV = structuredClone(base);
differentEV.config.evs.atk = 248;

assert.notEqual(getCandidateId(base), getCandidateId(differentIV));
assert.notEqual(getCandidateId(base), getCandidateId(differentEV));
assert.equal(getCandidateId(base), getCandidateId(structuredClone(base)));

const explicit = {
    name: 'Different display name',
    candidateId: 'explicit-candidate-001'
};
assert.equal(getCandidateId(explicit), 'explicit-candidate-001');

console.log('Same name, different IV: PASS');
console.log('Same name, different EV: PASS');
console.log('Identical candidate stability: PASS');
console.log('Explicit candidateId preservation: PASS');
console.log('ENEMY CANDIDATE IDENTITY TEST: PASS');
