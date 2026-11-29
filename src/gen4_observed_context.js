'use strict';

function toID(value){
    return String(value ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g,'');
}

function readEffect(pokemon,id){
    const value=pokemon?.volatileEffects?.[id]?.active;

    return typeof value==='boolean'
        ? value
        : null;
}

function buildObservedSpeedContext({
    pokemon,
    turn,
    weather='',
    weatherSuppressed=null,
    tailwind=null,
    completeEffectHistory=false
}={}){
    if(!pokemon || typeof pokemon!=='object'){
        throw new Error('Missing Pokemon observation');
    }

    if(!Number.isInteger(turn) || turn<0){
        throw new Error('Invalid observation turn');
    }

    if(typeof completeEffectHistory!=='boolean'){
        throw new Error('Invalid history completeness');
    }

    for(const value of [weatherSuppressed,tailwind]){
        if(value!==null && typeof value!=='boolean'){
            throw new Error('Invalid observed flag');
        }
    }

    const unresolved=[];

    const abilityKnown=
        typeof pokemon.ability==='string' &&
        pokemon.ability.length>0;

    const itemKnown=
        typeof pokemon.item==='string';

    const ability=toID(pokemon.ability);
    const item=toID(pokemon.item);

    if(!abilityKnown){
        unresolved.push('unknown-ability');
    }

    if(!itemKnown){
        unresolved.push('unknown-item');
    }

    function resolveEffect(id){
        const observed=readEffect(pokemon,id);

        if(observed!==null){
            return observed;
        }

        if(completeEffectHistory){
            return false;
        }

        unresolved.push('unknown-'+id);
        return null;
    }

    const embargo=resolveEffect('embargo');
    const gastroacid=resolveEffect('gastroacid');

    let slowStartActive=false;
    let unburdenActive=false;

    if(ability==='slowstart' && gastroacid!==true){
        slowStartActive=readEffect(pokemon,'slowstart');

        if(slowStartActive===null){
            unresolved.push('unknown-slowstart');
        }
    }

    if(ability==='unburden' && gastroacid!==true){
        if(!itemKnown || item===''){
            unburdenActive=readEffect(pokemon,'unburden');

            if(unburdenActive===null){
                unresolved.push('unknown-unburden');
            }
        }
    }

    if(tailwind===null){
        unresolved.push('unknown-tailwind');
    }

    if(weather && weatherSuppressed===null){
        unresolved.push('unknown-weather-suppression');
    }

    let activation='inactive';

    const currentActivation=
        pokemon.lastOrderActivation?.observedTurn===turn;

    if(currentActivation){
        unresolved.push('activation-requires-historical-item');
    }

    if(['quickclaw','custapberry'].includes(item)){
        activation='unknown';

        if(embargo!==true &&
           !(ability==='klutz' && gastroacid===false)){
            unresolved.push('unknown-order-activation');
        }
    }

    const context={
        weather,
        weatherSuppressed:weatherSuppressed ?? false,
        tailwind,
        embargo,
        gastroacid,
        slowStartActive,
        unburdenActive,
        activation
    };

    return {
        ready:unresolved.length===0,
        reasons:unresolved,
        context:unresolved.length===0 ? context : null
    };
}

module.exports={
    readEffect,
    buildObservedSpeedContext
};
