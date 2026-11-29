const {evaluateBuildContext} = require('./enemy_build_context');
const {normalizeCandidateWeights} = require('./enemy_candidate_weights');

function assignBuildPriors(builds, baseStats, moves = []) {
    const {roles:r, speed:s} = evaluateBuildContext(baseStats,moves);
    return normalizeCandidateWeights(builds,b=>{
        const e = b.evs;
        let w = 1;
        if(e.atk>0 && e.spa>0) w += r.mixed;
        else if(e.atk>0) w += r.physical;
        else if(e.spa>0) w += r.special;
        else if(e.def>e.spd) w += r.physicalDefense;
        else if(e.spd>e.def) w += r.specialDefense;

        if(b.ivs.spe<=3 && s.hasSlowIncentive) w *= 2;
        return w;
    });
}

module.exports = {assignBuildPriors};
