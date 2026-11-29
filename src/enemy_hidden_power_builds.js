const {generateTemplates} = require('./enemy_build_templates');
const {findHiddenPowerIVs} = require('./enemy_hidden_power_candidates');
const {calculateStats} = require('./enemy_stat_candidates');

function generateHiddenPowerBuilds(baseStats, type, power = 70, fixedHP = false) {
    return generateTemplates(baseStats, fixedHP).flatMap(b => {
        const low = ['atk','spe'].filter(s => b.ivs[s] <= 3);
        return findHiddenPowerIVs(type, power, low).map(ivs => ({
            ...b, ivs,
            stats: calculateStats({...b, baseStats, ivs, fixedHP}),
            hiddenPower: {type, power}
        }));
    });
}

module.exports = {generateHiddenPowerBuilds};
