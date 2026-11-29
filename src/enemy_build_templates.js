const {normalizeIVs, normalizeEVs, calculateStats} = require('./enemy_stat_candidates');

const templates = [
    ['Slow Physical', 'Brave', {hp:252, atk:252, def:4}, {spe:0}],
    ['Slow Special', 'Quiet', {hp:252, spa:252, def:4}, {spe:0}],
    ['Slow Defense', 'Relaxed', {hp:252, def:252, spd:4}, {spe:0}],
    ['Slow SpDefense', 'Sassy', {hp:252, spd:252, def:4}, {spe:0}],
    ['Mixed Fast', 'Naive', {atk:128, spa:128, spe:252}, {}],
    ['Mixed Power', 'Quiet', {hp:252, atk:128, spa:128}, {}],
    ['Mixed Wall', 'Bold', {hp:252, def:128, spd:128}, {}],
    ['Low Attack Special', 'Timid', {spa:252, spe:252, hp:4}, {atk:0}],
    ['Bulky Physical', 'Adamant', {hp:196, atk:252, spe:60}, {}],
    ['Bulky Special', 'Modest', {hp:196, spa:252, spe:60}, {}]
];

function generateTemplates(baseStats, fixedHP = false) {
    return templates.map(([name, nature, e, i]) => {
        const evs = normalizeEVs(e);
        const ivs = normalizeIVs(i);
        const stats = calculateStats({baseStats, nature, evs, ivs, fixedHP});
        return {name, nature, evs, ivs, stats};
    });
}

module.exports = {generateTemplates};
