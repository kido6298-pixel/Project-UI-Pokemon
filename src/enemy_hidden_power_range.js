const {generateBuildCandidates} = require('./enemy_build_candidates');
const {assignBuildPriors} = require('./enemy_build_priors');
const {getHiddenPowerSearchPowers} = require('./enemy_hidden_power_search_policy');

function generateHiddenPowerRange(baseStats,type,options={}){
    const {stage=0,moves=[],fixedHP=false}=options;
    const builds=[];

    for(const power of getHiddenPowerSearchPowers(stage)){
        const candidates=generateBuildCandidates(baseStats,{
            hiddenPower:{type,power},fixedHP
        });
        if(!candidates.length) continue;

        const weight=1/(1+70-power);
        for(const b of assignBuildPriors(candidates,baseStats,moves)){
            builds.push({
                ...b,
                probability:b.probability*weight
            });
        }
    }

    const total=builds.reduce((s,b)=>s+b.probability,0);
    if(total<=0) throw new Error('No candidates');

    return builds.map(b=>({
        ...b,probability:b.probability/total
    })).sort((a,b)=>b.probability-a.probability);
}

module.exports={generateHiddenPowerRange};
