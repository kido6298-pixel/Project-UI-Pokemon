'use strict';

const assert = require('node:assert/strict');
const {Dex} = require('pokemon-showdown');
const {
    Pokemon,Move,Generations,calculate
} = require('@smogon/calc');

const {predictDamage} = require('../src/damage');
const {hiddenPower} = require('../src/enemy_hidden_power');
const {generateHiddenPowerRange} = require('../src/enemy_hidden_power_range');
const {adaptBuildCandidate} = require('../src/enemy_build_adapter');
const {resolveHiddenPowerMove} = require('../src/enemy_hidden_power_move');

const gen = Generations.get(4);
const dex = Dex.mod('gen4');

const cases = [
    ['Zapdos','Ice','Pressure'],
    ['Zapdos','Grass','Pressure'],
    ['Bronzong','Fire','Levitate'],
    ['Heatran','Grass','Flash Fire']
];

const defender = {
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    evs:{}
};

let checked = 0;
let genericChecks = 0;
let typedChecks = 0;
let incompatibleChecks = 0;

for (const [species,type,ability] of cases) {
    const builds = generateHiddenPowerRange(
        dex.species.get(species).baseStats,
        type,{stage:0}
    );

    for (const build of builds) {
        const hp = hiddenPower(build.ivs);

        const adapted = adaptBuildCandidate(
            build,
            {species,hp:{percent:100}},
            ability
        );

        const attacker = adapted.config;

        const generic = resolveHiddenPowerMove({
            attacker,
            move:'Hidden Power'
        });

        const typed = resolveHiddenPowerMove({
            attacker,
            move:'Hidden Power '+type
        });

        assert.equal(generic.compatible,true);
        assert.equal(typed.compatible,true);
        assert.deepEqual(generic,typed);
        assert.deepEqual(generic.hiddenPower,hp);

        assert.equal(
            generic.moveOptions.overrides.basePower,
            hp.power
        );

        const prediction = predictDamage({
            attacker,
            defender,
            move:generic.move,
            moveOptions:generic.moveOptions
        });

        const reference = calculate(
            gen,
            new Pokemon(gen,species,attacker),
            new Pokemon(gen,defender.species,defender),
            new Move(gen,'Hidden Power '+type,{
                overrides:{basePower:hp.power}
            })
        );

        assert.deepEqual(
            prediction.rolls,
            reference.damage
        );

        const wrongType = type==='Ice'?'Fire':'Ice';

        const incompatible = resolveHiddenPowerMove({
            attacker,
            move:'Hidden Power '+wrongType
        });

        assert.equal(incompatible.compatible,false);

        checked++;
        genericChecks++;
        typedChecks++;
        incompatibleChecks++;
    }
}

const options = {
    isCrit:true,
    overrides:{basePower:100}
};

const original = structuredClone(options);

const ordinary = resolveHiddenPowerMove({
    attacker:{species:'Garchomp'},
    move:'Earthquake',
    moveOptions:options
});

assert.equal(ordinary.move,'Earthquake');
assert.equal(ordinary.hiddenPower,null);
assert.equal(ordinary.compatible,true);
assert.deepEqual(ordinary.moveOptions,original);

const corrected = resolveHiddenPowerMove({
    attacker:{ivs:{}},
    move:'Hidden Power',
    moveOptions:options
});

assert.equal(corrected.hiddenPower.type,'Dark');
assert.equal(corrected.hiddenPower.power,70);
assert.equal(corrected.moveOptions.isCrit,true);
assert.equal(corrected.moveOptions.overrides.basePower,70);
assert.deepEqual(options,original);

assert.equal(checked,720);

console.table({
    Candidates:checked,
    GenericMoveChecks:genericChecks,
    TypedMoveChecks:typedChecks,
    IncompatibleTypeChecks:incompatibleChecks
});

console.log('Hidden Power type resolution: PASS');
console.log('Hidden Power power resolution: PASS');
console.log('Damage distribution consistency: PASS');
console.log('Incompatible type detection: PASS');
console.log('Ordinary move compatibility: PASS');
console.log('Move options preservation: PASS');
console.log('Input immutability: PASS');

console.log('ENEMY HIDDEN POWER MOVE TEST: PASS');
