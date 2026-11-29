const {getHPPercent}=require('./enemy_hp_percent');

function adaptBuildCandidate(build, observed, ability, item='') {
    const maxHP=build.stats.hp;
    const percent=getHPPercent(observed.hp) ?? 100;

    if(!Number.isFinite(percent) || percent<0 || percent>100)
        throw new Error('Invalid HP percent');

    const candidateId=JSON.stringify([
        observed.species,ability,item,build.candidateId
    ]);

    return {
        ...build,
        candidateId,
        name:build.name,
        displayName:build.name,
        config:{
            species:observed.species,
            level:50,
            nature:build.nature,
            ivs:{...build.ivs},
            evs:{...build.evs},
            ability,
            item,
            status:observed.status || '',
            boosts:{...observed.boosts},
            curHP:Math.ceil(maxHP*percent/100)
        },
        maxHP
    };
}

module.exports={adaptBuildCandidate};
