const {generateTemplates} = require('./enemy_build_templates');
const {generateHiddenPowerBuilds} = require('./enemy_hidden_power_builds');

function generateBuildCandidates(baseStats, options = {}) {
    const {hiddenPower, fixedHP = false} = options;
    const builds = hiddenPower
        ? generateHiddenPowerBuilds(baseStats, hiddenPower.type, hiddenPower.power ?? 70, fixedHP)
        : generateTemplates(baseStats, fixedHP);

    return builds.map(b => ({
        ...b,
        candidateId: JSON.stringify([b.name,b.nature,b.ivs,b.evs])
    }));
}

module.exports = {generateBuildCandidates};
