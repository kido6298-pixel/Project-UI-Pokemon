'use strict';

const {Dex} = require('pokemon-showdown');
const {estimateEnemyBuilds} = require('./enemy_builds');
const {estimateExpandedBuilds} = require('./enemy_expanded_builds');
const {generateHiddenPowerRange} = require('./enemy_hidden_power_range');
const {adaptBuildCandidate} = require('./enemy_build_adapter');

const TYPES = Object.freeze([
    'Fighting','Flying','Poison','Ground',
    'Rock','Bug','Ghost','Steel',
    'Fire','Water','Grass','Electric',
    'Psychic','Ice','Dragon','Dark'
]);

function detectHiddenPower(moves = []) {
    let detected = false;
    const known = new Set();

    for (const move of moves) {
        const match = /^Hidden Power(?: ([A-Za-z]+))?$/i.exec(move);

        if (!match) continue;

        detected = true;

        if (match[1]) {
            const type = TYPES.find(
                t => t.toLowerCase() === match[1].toLowerCase()
            );

            if (!type) {
                throw new Error('Invalid Hidden Power type');
            }

            known.add(type);
        }
    }

    if (known.size > 1) {
        throw new Error('Conflicting Hidden Power types');
    }

    return {
        detected,
        type:[...known][0] || null
    };
}

function estimateHiddenPowerAwareBuilds(
    observed,
    {stage = 0} = {}
) {
    const hp = detectHiddenPower(observed.moves || []);

    if (!hp.detected) {
        return estimateExpandedBuilds(observed);
    }

    const species = Dex.mod('gen4').species.get(
        observed.species
    );

    const stats = species.baseStats;

    const legacy = estimateEnemyBuilds(observed);
    const contexts = new Map();

    for (const build of legacy) {
        const {ability,item} = build.config;
        const key = JSON.stringify([ability,item]);

        if (!contexts.has(key)) {
            contexts.set(key,{
                ability,item,mass:0
            });
        }

        contexts.get(key).mass += build.probability;
    }

    const types = hp.type ? [hp.type] : TYPES;
    const candidates = [];

    for (const type of types) {
        const builds = generateHiddenPowerRange(
            stats,type,{
                stage,
                moves:observed.moves || [],
                fixedHP:stats.hp===1
            }
        );

        for (const context of contexts.values()) {
            for (const build of builds) {
                candidates.push({
                    ...adaptBuildCandidate(
                        build,
                        observed,
                        context.ability,
                        context.item
                    ),
                    probability:
                        build.probability *
                        context.mass / types.length
                });
            }
        }
    }

    const total = candidates.reduce(
        (sum,b)=>sum+b.probability,0
    );

    if (!Number.isFinite(total) || total<=0) {
        throw new Error('No valid Hidden Power candidates');
    }

    const ids = new Set();

    for (const build of candidates) {
        if (ids.has(build.candidateId)) {
            throw new Error('Duplicate Hidden Power candidate');
        }

        ids.add(build.candidateId);
        build.probability /= total;
    }

    return candidates.sort(
        (a,b)=>b.probability-a.probability
    );
}

module.exports = {
    TYPES,
    detectHiddenPower,
    estimateHiddenPowerAwareBuilds
};
