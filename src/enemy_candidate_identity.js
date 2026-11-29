'use strict';

const {
    STATS,
    normalizeIVs,
    normalizeEVs
} = require('./enemy_stat_candidates');

function getCandidateId(build) {
    if (typeof build.candidateId === 'string' &&
        build.candidateId.length > 0) {
        return build.candidateId;
    }

    const config = build.config || {};

    const ivs = normalizeIVs(
        config.ivs || build.ivs || {}
    );

    const evs = normalizeEVs(
        config.evs || build.evs || {}
    );

    return JSON.stringify([
        'legacy-v2',
        build.name || '',
        config.species || '',
        config.level ?? 50,
        config.ability || '',
        config.item || '',
        config.nature || build.nature || 'Hardy',
        STATS.map(s => ivs[s]),
        STATS.map(s => evs[s]),
        STATS.map(s => build.stats?.[s] ?? null)
    ]);
}

module.exports = {getCandidateId};
