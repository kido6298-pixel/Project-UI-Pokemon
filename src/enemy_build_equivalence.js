const {hiddenPower} = require('./enemy_hidden_power');
const {STATS} = require('./enemy_stat_candidates');

function groupEquivalentBuilds(builds) {
    const groups = new Map();
    for (const b of builds) {
        const hp = hiddenPower(b.ivs);
        const key = JSON.stringify([
            STATS.map(s=>b.stats[s]),
            hp.type,hp.power
        ]);
        if (!Number.isFinite(b.probability) || b.probability<=0)
            throw new Error('Invalid probability');
        if (!groups.has(key))
            groups.set(key,{key,representative:b,probability:0,members:[]});
        const g = groups.get(key);
        g.probability += b.probability;
        g.members.push(b);
    }
    return [...groups.values()].sort((a,b)=>b.probability-a.probability);
}

module.exports = {groupEquivalentBuilds};
