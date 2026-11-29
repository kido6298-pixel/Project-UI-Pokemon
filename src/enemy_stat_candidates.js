'use strict';

const STATS = Object.freeze([
    'hp', 'atk', 'def', 'spa', 'spd', 'spe'
]);

const NATURES = Object.freeze({
    Hardy:   [null, null],
    Lonely:  ['atk', 'def'],
    Brave:   ['atk', 'spe'],
    Adamant: ['atk', 'spa'],
    Naughty: ['atk', 'spd'],

    Bold:    ['def', 'atk'],
    Docile:  [null, null],
    Relaxed: ['def', 'spe'],
    Impish:  ['def', 'spa'],
    Lax:     ['def', 'spd'],

    Timid:   ['spe', 'atk'],
    Hasty:   ['spe', 'def'],
    Serious: [null, null],
    Jolly:   ['spe', 'spa'],
    Naive:   ['spe', 'spd'],

    Modest:  ['spa', 'atk'],
    Mild:    ['spa', 'def'],
    Quiet:   ['spa', 'spe'],
    Bashful: [null, null],
    Rash:    ['spa', 'spd'],

    Calm:    ['spd', 'atk'],
    Gentle:  ['spd', 'def'],
    Sassy:   ['spd', 'spe'],
    Careful: ['spd', 'spa'],
    Quirky:  [null, null]
});

for (const nature of Object.values(NATURES)) {
    Object.freeze(nature);
}

function integer(value, min, max, label) {
    if (
        !Number.isInteger(value) ||
        value < min ||
        value > max
    ) {
        throw new Error('Invalid ' + label);
    }

    return value;
}

function validateStat(stat) {
    if (!STATS.includes(stat)) {
        throw new Error('Invalid stat');
    }
}

function validateNature(nature) {
    if (!Object.hasOwn(NATURES, nature)) {
        throw new Error('Invalid nature');
    }
}

function normalizeSpread(values, fallback, maximum) {
    if (
        !values ||
        typeof values !== 'object' ||
        Array.isArray(values)
    ) {
        throw new Error('Invalid spread');
    }

    for (const stat of Object.keys(values)) {
        validateStat(stat);
    }

    return Object.fromEntries(
        STATS.map(stat => [
            stat,
            integer(
                Object.hasOwn(values, stat)
                    ? values[stat]
                    : fallback,
                0,
                maximum,
                stat
            )
        ])
    );
}

function normalizeIVs(ivs = {}) {
    return normalizeSpread(ivs, 31, 31);
}

function normalizeEVs(evs = {}) {
    const result = normalizeSpread(evs, 0, 255);

    const total = Object.values(result).reduce(
        (sum, value) => sum + value, 0
    );

    if (total > 510) {
        throw new Error('EV total exceeds 510');
    }

    return result;
}

function natureMultiplier(stat, nature) {
    validateStat(stat);
    validateNature(nature);

    const [increased, decreased] = NATURES[nature];

    if (stat === 'hp') return 100;
    if (stat === increased) return 110;
    if (stat === decreased) return 90;

    return 100;
}

function calculateStat({
    stat,
    base,
    iv = 31,
    ev = 0,
    nature = 'Hardy',
    level = 50,
    fixedHP = false
}) {
    validateStat(stat);
    validateNature(nature);

    integer(base, 1, 255, 'base stat');
    integer(iv, 0, 31, 'IV');
    integer(ev, 0, 255, 'EV');
    integer(level, 1, 100, 'level');

    if (typeof fixedHP !== 'boolean') {
        throw new Error('Invalid fixedHP');
    }

    const core = Math.floor(
        (
            2 * base +
            iv +
            Math.floor(ev / 4)
        ) * level / 100
    );

    if (stat === 'hp') {
        return fixedHP ? 1 : core + level + 10;
    }

    return Math.floor(
        (core + 5) *
        natureMultiplier(stat, nature) / 100
    );
}

function calculateStats({
    baseStats,
    ivs = {},
    evs = {},
    nature = 'Hardy',
    level = 50,
    fixedHP = false
}) {
    const normalizedIVs = normalizeIVs(ivs);
    const normalizedEVs = normalizeEVs(evs);

    return Object.fromEntries(
        STATS.map(stat => [
            stat,
            calculateStat({
                stat,
                base: baseStats[stat],
                iv: normalizedIVs[stat],
                ev: normalizedEVs[stat],
                nature,
                level,
                fixedHP
            })
        ])
    );
}

function enumerateStatCandidates({
    stat,
    base,
    nature = 'Hardy',
    level = 50,
    target = null,
    fixedHP = false
}) {
    if (target !== null) {
        integer(target, 1, 9999, 'target stat');
    }

    const groups = new Map();

    for (let iv = 0; iv <= 31; iv++) {
        // EVs with the same floor(EV / 4)
        // are represented by one interval.
        for (let ev = 0; ev <= 252; ev += 4) {
            const value = calculateStat({
                stat,
                base,
                iv,
                ev,
                nature,
                level,
                fixedHP
            });

            if (target !== null && value !== target) {
                continue;
            }

            if (!groups.has(value)) {
                groups.set(value, []);
            }

            groups.get(value).push({
                iv,
                evMin: ev,
                evMax: Math.min(ev + 3, 255)
            });
        }
    }

    return [...groups.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([value, combinations]) => ({
            value,
            combinations
        }));
}

module.exports = {
    STATS,
    NATURES,
    normalizeIVs,
    normalizeEVs,
    natureMultiplier,
    calculateStat,
    calculateStats,
    enumerateStatCandidates
};
