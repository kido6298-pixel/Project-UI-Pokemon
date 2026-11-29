'use strict';

const {Dex}=require('pokemon-showdown');
const {predictDamage}=require('./damage');
const {
    resolveDamageEffectContext
}=require('./gen4_damage_effect_context');
const {
    resolveDamageFieldContext
}=require('./gen4_damage_field_context');
const {
    buildDamageDistribution
}=require('./gen4_damage_distribution');

const dex=Dex.mod('gen4');

// Initial validated scope: ordinary single-hit moves.
const SUPPORTED_MOVES=new Set([
    'flamethrower','firepunch','icebeam',
    'thunderbolt','earthquake','closecombat',
    'dragonclaw','dragonpulse','surf',
    'stoneedge','shadowball','psychic',
    'energyball','crunch'
]);

function deferred(reasons){
    return {
        ready:false,
        reasons,
        prediction:null,
        distribution:null
    };
}

function predictObservedDamage({
    attacker,
    defender,
    attackerEffects={},
    defenderEffects={},
    fieldContext={},
    move,
    critical=null,
    completeContext=false
}={}){
    if(completeContext!==true){
        return deferred(['incomplete-damage-context']);
    }

    if(typeof critical!=='boolean'){
        return deferred(['unknown-critical-state']);
    }

    const data=dex.moves.get(move||'');

    if(!data.exists||data.gen>4||
       !SUPPORTED_MOVES.has(data.id)){
        return deferred(['unsupported-move']);
    }

    const a=resolveDamageEffectContext({
        ...attackerEffects,
        config:attacker
    });

    const d=resolveDamageEffectContext({
        ...defenderEffects,
        config:defender
    });

    const f=resolveDamageFieldContext(fieldContext);

    const reasons=[
        ...a.reasons.map(r=>'attacker:'+r),
        ...d.reasons.map(r=>'defender:'+r),
        ...f.reasons.map(r=>'field:'+r)
    ];

    if(!a.ready||!d.ready||!f.ready){
        return deferred(reasons);
    }

    // Activation-dependent abilities need explicit state.
    for(const [side,config] of [
        ['attacker',a.config],
        ['defender',d.config]
    ]){
        const id=(config.ability||'')
            .toLowerCase().replace(/[^a-z0-9]/g,'');

        if(['flashfire','slowstart'].includes(id)&&
           typeof config.abilityOn!=='boolean'){
            reasons.push(side+':unknown-ability-activation');
        }

        if(['intimidate','download'].includes(id)){
            reasons.push(side+':unsupported-entry-ability');
        }
    }

    if(reasons.length){
        return deferred(reasons);
    }

    const prediction=predictDamage({
        attacker:a.config,
        defender:d.config,
        move:data.name,
        field:f.field,
        moveOptions:{isCrit:critical}
    });

    const distribution=buildDamageDistribution({
        rolls:prediction.rolls,
        mode:prediction.immune?'immune':'single'
    });

    if(!distribution.ready){
        return deferred([distribution.reason]);
    }

    return {
        ready:true,
        reasons:[],
        prediction,
        distribution
    };
}

module.exports={predictObservedDamage};
