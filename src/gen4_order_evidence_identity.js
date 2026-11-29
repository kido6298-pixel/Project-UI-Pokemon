'use strict';

function canonical(value){
    if(Array.isArray(value)){
        return value.map(canonical);
    }

    if(value && typeof value==='object'){
        return Object.fromEntries(
            Object.keys(value).sort().map(
                key=>[key,canonical(value[key])]
            )
        );
    }

    return value;
}

function id(value){
    return typeof value==='string'
        ? value.toLowerCase().replace(/[^a-z0-9]/g,'')
        : null;
}

function configState(config={}){
    return {
        species:id(config.species),
        level:config.level,
        nature:id(config.nature),
        ability:id(config.ability),
        item:id(config.item),
        status:id(config.status),
        speedBoost:config.boosts?.spe ?? 0,
        evs:config.evs,
        ivs:config.ivs,
        stats:config.stats,
        baseStats:config.baseStats
    };
}

function observedState(pokemon){
    const effects={};

    for(const name of [
        'embargo','gastroacid','slowstart','unburden'
    ]){
        const active=
            pokemon?.volatileEffects?.[name]?.active;

        effects[name]=typeof active==='boolean'
            ? active
            : null;
    }

    return {
        ability:id(pokemon?.ability),
        item:id(pokemon?.item),
        status:id(pokemon?.status),
        speedBoost:pokemon?.boosts?.spe ?? 0,
        effects
    };
}

function getOrderEvidenceSignature(options,builds){
    if(options?.mechanics!=='gen4-observed' ||
       options.candidateCoverageConfirmed!==true ||
       options.completeEffectHistory!==true ||
       !options.own ||
       !Array.isArray(builds)){
        return null;
    }

    // Activation timing is not yet fully validated.
    for(const pokemon of [
        options.ownObserved,
        options.enemyObserved
    ]){
        if(pokemon?.lastOrderActivation?.observedTurn
           ===options.turn){
            return null;
        }
    }

    const candidates=builds.map(b=>({
        candidateId:b.candidateId,
        config:configState(b.config)
    })).sort((a,b)=>
        String(a.candidateId).localeCompare(
            String(b.candidateId)
        )
    );

    return JSON.stringify(canonical({
        own:configState(options.own),
        ownObserved:observedState(
            options.ownObserved
        ),
        enemyObserved:observedState(
            options.enemyObserved
        ),
        ownFirst:options.ownFirst,
        ownPriority:options.ownPriority,
        enemyPriority:options.enemyPriority,
        weather:id(options.weather),
        ownTailwind:options.ownTailwind,
        enemyTailwind:options.enemyTailwind,
        trickRoom:options.trickRoom,
        candidates
    }));
}

module.exports={getOrderEvidenceSignature};
