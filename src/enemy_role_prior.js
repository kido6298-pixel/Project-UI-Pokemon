const {Dex} = require('pokemon-showdown');
const dex = Dex.mod('gen4');

function evaluateRoles(baseStats, moves = []) {
    const attacks = [...new Set(moves.map(m=>dex.moves.get(m).id))]
        .map(m=>dex.moves.get(m))
        .filter(m=>m.exists && m.gen<=4);

    const physical = attacks.filter(m=>m.category==='Physical').length;
    const special = attacks.filter(m=>m.category==='Special').length;
    const a = baseStats.atk * (1+physical);
    const c = baseStats.spa * (1+special);

    return {
        physical: a/(a+c),
        special: c/(a+c),
        mixed: 2*Math.min(a,c)/(a+c),
        physicalDefense: baseStats.def/(baseStats.def+baseStats.spd),
        specialDefense: baseStats.spd/(baseStats.def+baseStats.spd)
    };
}

module.exports = {evaluateRoles};
