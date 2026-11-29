'use strict';

const {
    resolveGen4Effects
}=require('./gen4_effect_suppression');

function resolveDamageEffectContext({
    config,
    embargo=null,
    gastroacid=null
}={}){
    if(!config || typeof config!=='object'){
        throw new TypeError('Missing Pokemon config');
    }

    for(const value of [embargo,gastroacid]){
        if(value!==null && typeof value!=='boolean'){
            throw new TypeError('Invalid suppression flag');
        }
    }

    const reasons=[];

    if(typeof config.ability!=='string' ||
       !config.ability.trim()){
        reasons.push('unknown-ability');
    }

    if(typeof config.item!=='string'){
        reasons.push('unknown-item');
    }

    if(embargo===null){
        reasons.push('unknown-embargo');
    }

    if(gastroacid===null){
        reasons.push('unknown-gastro-acid');
    }

    if(reasons.length){
        return {
            ready:false,
            reasons,
            config:null,
            effects:null
        };
    }

    const effects=resolveGen4Effects({
        ability:config.ability,
        item:config.item,
        embargo,
        gastroacid
    });

    const resolved=structuredClone(config);

    if(effects.ignoringAbility){
        resolved.ability='Pressure';
        resolved.abilityOn=false;
    }

    if(effects.ignoringItem){
        resolved.item='';
    }

    return {
        ready:true,
        reasons:[],
        config:resolved,
        effects
    };
}

module.exports={resolveDamageEffectContext};
