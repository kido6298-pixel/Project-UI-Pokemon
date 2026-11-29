const {hiddenPower} = require('./enemy_hidden_power');
const {STATS} = require('./enemy_stat_candidates');

function computeHiddenPowerIVs(type, power = 70, lowStats = []) {
    const results = [];
    for (let n = 0; n < 4096; n++) {
        const ivs = Object.fromEntries(STATS.map((s,i) => {
            const bits = (n >> (i*2)) & 3;
            return [s, lowStats.includes(s) ? bits : 31-bits];
        }));
        const hp = hiddenPower(ivs);
        if (hp.type === type && hp.power === power) results.push(ivs);
    }
    const score = v => STATS.reduce((a,s)=>a+(lowStats.includes(s)?-v[s]:v[s]),0);
    return results.sort((a,b)=>score(b)-score(a));
}

const cache = new Map();

function findHiddenPowerIVs(type, power = 70, lowStats = []) {
    const low = [...new Set(lowStats)].sort();
    const key = JSON.stringify([type,power,low]);
    if (!cache.has(key)) {
        if (cache.size >= 512) cache.clear();
        cache.set(key,computeHiddenPowerIVs(type,power,low));
    }
    return cache.get(key).map(v=>({...v}));
}

module.exports = {findHiddenPowerIVs,computeHiddenPowerIVs};
