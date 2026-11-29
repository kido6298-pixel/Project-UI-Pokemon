'use strict';

const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { Dex } = require('pokemon-showdown');

const {
    getMoveProfile,
    buildMoveCatalog,
    summarizeMoveCatalog
} = require('../src/strategic_move_profile');

const dex = Dex.mod('gen4');

const cases = [
    ['Gyro Ball', 'variable_power'],
    ['Grass Knot', 'variable_power'],
    ['Hidden Power', 'hidden_power'],
    ['Seismic Toss', 'fixed_damage'],
    ['Night Shade', 'fixed_damage'],
    ['Super Fang', 'hp_dependent'],
    ['Endeavor', 'hp_dependent'],
    ['Eruption', 'hp_dependent'],
    ['Water Spout', 'hp_dependent'],
    ['Explosion', 'self_faint'],
    ['Self-Destruct', 'self_faint'],
    ['Pursuit', 'switch_dependent'],
    ['Sucker Punch', 'action_dependent'],
    ['Fake Out', 'action_dependent'],
    ['Focus Punch', 'action_dependent'],
    ['Counter', 'retaliation'],
    ['Mirror Coat', 'retaliation'],
    ['Metal Burst', 'retaliation'],
    ['Rock Blast', 'multihit'],
    ['Bullet Seed', 'multihit'],
    ['Double Hit', 'multihit'],
    ['Flare Blitz', 'recoil'],
    ['Double-Edge', 'recoil'],
    ['Drain Punch', 'drain'],
    ['Giga Drain', 'drain'],
    ['Solar Beam', 'charge'],
    ['Fly', 'charge'],
    ['Hyper Beam', 'recharge'],
    ['Giga Impact', 'recharge'],
    ['Outrage', 'action_lock'],
    ['Ice Beam', 'secondary_effect'],
    ['Iron Head', 'secondary_effect'],
    ['Stone Edge', 'critical_modifier'],
    ['Night Slash', 'critical_modifier'],
    ['Natural Gift', 'item_dependent'],
    ['Fling', 'item_dependent'],
    ['Weather Ball', 'weather_dependent'],
    ['Sheer Cold', 'one_hit_ko'],
    ['Rapid Spin', 'state_dependent'],
    ['Brick Break', 'state_dependent'],
    ['Hypnosis', 'status_move'],
    ['Calm Mind', 'status_move'],
    ['Protect', 'status_move'],
    ['Sleep Talk', 'move_selection_dependent']
];

console.log('\n=== TARGET MOVE CLASSIFICATION ===');

for (const [name, expected] of cases) {
    const profile = getMoveProfile(name);

    assert.ok(
        profile.tags.includes(expected),
        `${name}: missing ${expected}`
    );

    assert.equal(profile.classificationOnly, true);
    assert.equal(profile.evaluationImplemented, false);
    assert.equal(profile.executionAuthorized, false);
    assert.equal(profile.formalEvidenceAuthorized, false);

    console.log(`${name}: ${profile.tags.join(', ')}`);
}

console.log(`Target classification: ${cases.length}/${cases.length} PASS`);

console.log('\n=== MULTIPLE EFFECTS ===');

const flare = getMoveProfile('Flare Blitz');

assert.ok(flare.tags.includes('recoil'));
assert.ok(flare.tags.includes('secondary_effect'));
assert.ok(flare.properties.includes('contact'));

const solar = getMoveProfile('Solar Beam');

assert.ok(solar.tags.includes('charge'));
assert.ok(solar.tags.includes('weather_dependent'));

const gyro = getMoveProfile('Gyro Ball');

assert.ok(gyro.requiredInputs.includes('own_effective_speed'));
assert.ok(gyro.requiredInputs.includes('enemy_effective_speed'));

assert.ok(
    getMoveProfile('Grass Knot')
        .requiredInputs.includes('enemy_weight')
);

const hp = getMoveProfile('Hidden Power');

assert.ok(hp.requiredInputs.includes('hidden_power_type'));
assert.ok(hp.requiredInputs.includes('hidden_power_base_power'));

assert.ok(
    getMoveProfile('Explosion')
        .requiredInputs.includes('remaining_party_counts')
);

console.log('Multiple effects and required inputs: PASS');

console.log('\n=== INVALID AND OUT-OF-GENERATION MOVES ===');

for (const invalid of [
    '', ' ', null, undefined, 123,
    'not-a-real-move',
    'Polar Flare',
    'Moonblast',
    'Scald',
    'Terastal Blast'
]) {
    assert.throws(() => getMoveProfile(invalid));
}

console.log('Invalid move rejection: PASS');

console.log('\n=== FULL GEN 4 CATALOG ===');

const catalog = buildMoveCatalog();
const summary = summarizeMoveCatalog(catalog);

assert.ok(catalog.length > 400);

assert.equal(
    Object.values(summary.categories).reduce((a, b) => a + b, 0),
    catalog.length
);

const expectedIds = [...new Set(
    dex.moves.all()
        .filter(move =>
            move.exists &&
            Number.isInteger(move.gen) &&
            move.gen >= 1 &&
            move.gen <= 4 &&
            !move.isNonstandard
        )
        .map(move => move.id)
)].sort();

assert.deepEqual(
    catalog.map(profile => profile.id).sort(),
    expectedIds
);

for (const profile of catalog) {
    assert.equal(profile.generation, 4);
    assert.equal(profile.executionAuthorized, false);
    assert.equal(profile.formalEvidenceAuthorized, false);

    assert.equal(
        new Set(profile.tags).size,
        profile.tags.length
    );

    assert.equal(
        new Set(profile.requiredInputs).size,
        profile.requiredInputs.length
    );

    if (profile.category === 'special_attack') {
        assert.ok(profile.tags.length > 0);
        assert.ok(profile.requiredInputs.length > 0);
    }

    if (profile.damageCategory === 'Status') {
        assert.equal(profile.category, 'status_move');
    }

    if (profile.callbacks.length > 0) {
        assert.ok(profile.tags.includes('custom_mechanics'));
    }
}

assert.throws(() => summarizeMoveCatalog([catalog[0], catalog[0]]));

console.log(JSON.stringify(summary, null, 2));

console.log('\n=== MUTATION ISOLATION ===');

const changed = getMoveProfile('Flare Blitz');
changed.tags.length = 0;
changed.requiredInputs.push('invalid_input');

assert.deepEqual(getMoveProfile('Flare Blitz'), flare);

console.log('Mutation isolation: PASS');

console.log('\n=== DETERMINISTIC STRESS TEST ===');

const baseline = new Map(
    catalog.map(profile => [profile.id, JSON.stringify(profile)])
);

const start = performance.now();
let count = 0;

for (let round = 0; round < 25; round++) {
    for (const profile of catalog) {
        assert.equal(
            JSON.stringify(getMoveProfile(profile.id)),
            baseline.get(profile.id)
        );

        count++;
    }
}

const elapsed = performance.now() - start;

assert.deepEqual(buildMoveCatalog(), catalog);

console.log(`Deterministic profiles: ${count}/${count}`);
console.log(`Elapsed ms: ${elapsed.toFixed(3)}`);
console.log(`Mean ms: ${(elapsed / count).toFixed(6)}`);

console.log('\n=== BASIC ATTACK EXAMPLES ===');

for (const name of ['Earthquake', 'Dragon Claw', 'Surf', 'Tackle']) {
    const profile = getMoveProfile(name);
    console.log(JSON.stringify({
        name: profile.name,
        category: profile.category,
        tags: profile.tags,
        callbacks: profile.callbacks
    }));
}

console.log('\nBI010-3-E-2 CLASSIFICATION TEST: PASS');
