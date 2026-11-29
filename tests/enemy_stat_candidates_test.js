'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { Dex } = require('pokemon-showdown');
const {
    Pokemon,
    Generations
} = require('@smogon/calc');

const {
    STATS,
    NATURES,
    normalizeIVs,
    normalizeEVs,
    calculateStat,
    calculateStats,
    enumerateStatCandidates
} = require('../src/enemy_stat_candidates');

const dex = Dex.mod('gen4');
const gen = Generations.get(4);

test('default IVs are all 31', () => {
    assert.deepEqual(
        Object.values(normalizeIVs()),
        [31, 31, 31, 31, 31, 31]
    );
});

test('all 32 IV values are supported', () => {
    for (let iv = 0; iv <= 31; iv++) {
        assert.equal(normalizeIVs({spe: iv}).spe, iv);
    }
});

test('invalid IVs are rejected', () => {
    for (const value of [-1, 32, 1.5, null, '31']) {
        assert.throws(() => normalizeIVs({spe: value}));
    }

    assert.throws(() => normalizeIVs({speed: 31}));
});

test('Gen4 EV limits are preserved', () => {
    assert.equal(
        normalizeEVs({hp: 255, atk: 255}).hp,
        255
    );

    assert.throws(() => normalizeEVs({hp: 256}));

    assert.throws(() => normalizeEVs({
        hp: 255, atk: 255, spe: 1
    }));
});

test('all 25 natures are supported', () => {
    assert.equal(Object.keys(NATURES).length, 25);
});

test('baseline Garchomp stats', () => {
    assert.deepEqual(
        calculateStats({
            baseStats: dex.species.get('Garchomp').baseStats
        }),
        {
            hp: 183,
            atk: 150,
            def: 115,
            spa: 100,
            spd: 105,
            spe: 122
        }
    );
});

test('intentional minimum Speed values', () => {
    for (const [species, expected] of [
        ['Bronzong', 34],
        ['Snorlax', 31],
        ['Abomasnow', 58],
        ['Scizor', 63]
    ]) {
        const result = calculateStats({
            baseStats: dex.species.get(species).baseStats,
            nature: 'Brave',
            ivs: {spe: 0}
        });

        assert.equal(result.spe, expected);
    }
});

test('Shedinja fixed HP', () => {
    assert.equal(
        calculateStat({
            stat: 'hp',
            base: 1,
            fixedHP: true
        }),
        1
    );
});

test('same stat can have different IV and EV values', () => {
    const result = enumerateStatCandidates({
        stat: 'spe',
        base: 102,
        target: 122
    });

    assert.equal(result.length, 1);

    const combinations = result[0].combinations;

    assert.ok(combinations.some(c =>
        c.iv === 31 && c.evMin === 0
    ));

    assert.ok(combinations.some(c =>
        c.iv === 30 && c.evMin === 0
    ));

    assert.ok(combinations.some(c =>
        c.iv === 29 && c.evMin === 4
    ));
});

test('enumeration preserves all individual IV EV pairs', () => {
    const result = enumerateStatCandidates({
        stat: 'spe',
        base: 33,
        nature: 'Brave'
    });

    const count = result.reduce(
        (total, group) =>
            total + group.combinations.reduce(
                (sum, c) =>
                    sum + c.evMax - c.evMin + 1,
                0
            ),
        0
    );

    assert.equal(count, 32 * 256);

    assert.equal(result[0].value, 34);
});

test('all enumerated combinations reproduce their stat', () => {
    const groups = enumerateStatCandidates({
        stat: 'def',
        base: 116,
        nature: 'Relaxed'
    });

    for (const group of groups) {
        for (const c of group.combinations) {
            for (let ev = c.evMin; ev <= c.evMax; ev++) {
                assert.equal(
                    calculateStat({
                        stat: 'def',
                        base: 116,
                        nature: 'Relaxed',
                        iv: c.iv,
                        ev
                    }),
                    group.value
                );
            }
        }
    }
});

test('invalid nature and stat are rejected', () => {
    assert.throws(() => calculateStat({
        stat: 'spe',
        base: 100,
        nature: 'Unknown'
    }));

    assert.throws(() => calculateStat({
        stat: 'speed',
        base: 100
    }));
});

test('cross-check all natures against Smogon calculator', () => {
    let comparisons = 0;

    const speciesList = [
        'Garchomp', 'Bronzong', 'Tyranitar',
        'Zapdos', 'Scizor', 'Abomasnow',
        'Snorlax', 'Suicune', 'Heatran',
        'Infernape', 'Shedinja'
    ];

    const spreads = [
        {ivs: {}, evs: {}},
        {
            ivs: {spe: 0, atk: 0},
            evs: {hp: 252, def: 252, spd: 4}
        },
        {
            ivs: {hp: 30, def: 29, spa: 30},
            evs: {spa: 252, spe: 252, hp: 4}
        },
        {
            ivs: {hp: 17, atk: 23, spe: 11},
            evs: {hp: 196, atk: 116, spe: 196}
        },
        {
            ivs: {spe: 1, atk: 28},
            evs: {hp: 255, atk: 255}
        }
    ];

    for (const species of speciesList) {
        const baseStats =
            dex.species.get(species).baseStats;

        for (const nature of Object.keys(NATURES)) {
            for (const spread of spreads) {
                const ivs = normalizeIVs(spread.ivs);
                const evs = normalizeEVs(spread.evs);

                const expected = new Pokemon(
                    gen, species, {
                        level: 50,
                        nature,
                        ivs,
                        evs
                    }
                );

                const actual = calculateStats({
                    baseStats,
                    nature,
                    ivs,
                    evs,
                    fixedHP: species === 'Shedinja'
                });

                for (const stat of STATS) {
                    assert.equal(
                        actual[stat],
                        expected.rawStats[stat],
                        species + ' / ' + nature +
                            ' / ' + stat
                    );

                    comparisons++;
                }
            }
        }
    }

    console.log('Stat comparisons:', comparisons);

    assert.equal(comparisons, 8250);
});
