const {Dex}=require('pokemon-showdown');
const {estimateEnemyBuilds}=require('./enemy_builds');
const {generateBuildCandidates}=require('./enemy_build_candidates');
const {assignBuildPriors}=require('./enemy_build_priors');
const {adaptBuildCandidate}=require('./enemy_build_adapter');

function estimateExpandedBuilds(observed){
    const legacy=estimateEnemyBuilds(observed);
    const species=Dex.mod('gen4').species.get(observed.species);
    const stats=species.baseStats;

    const modern=assignBuildPriors(
        generateBuildCandidates(stats,{fixedHP:stats.hp===1}),
        stats,observed.moves || []
    );

    const contexts=new Map();
    for(const b of legacy){
        const {ability,item}=b.config;
        const key=JSON.stringify([ability,item]);
        if(!contexts.has(key))
            contexts.set(key,{ability,item,mass:0});
        contexts.get(key).mass+=b.probability;
    }

    const added=[...contexts.values()].flatMap(c=>
        modern.map(b=>({
            ...adaptBuildCandidate(b,observed,c.ability,c.item),
            probability:b.probability*c.mass*0.5
        }))
    );

    return [
        ...legacy.map(b=>({...b,probability:b.probability*0.5})),
        ...added
    ].sort((a,b)=>b.probability-a.probability);
}

module.exports={estimateExpandedBuilds};
