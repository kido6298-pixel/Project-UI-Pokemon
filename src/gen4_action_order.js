'use strict';

const {
    resolveGen4Effects
}=require('./gen4_effect_suppression');

function toID(value){
    return String(value ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g,'');
}

function validateSide(side){
    if(!side || !Number.isInteger(side.speed) ||
       side.speed<0){
        throw new Error('Invalid effective speed');
    }

    if(!Number.isInteger(side.priority ?? 0)){
        throw new Error('Invalid move priority');
    }

    if(side.activation!==undefined &&
       !['active','inactive','unknown'].includes(
           side.activation
       )){
        throw new Error('Invalid activation state');
    }
}

function getOrderModifier(side){
    const {item,ability}=resolveGen4Effects(side);

    let modifier=0;

    if(['laggingtail','fullincense'].includes(item)){
        modifier=-2;
    }else if(ability==='stall'){
        modifier=-1;
    }

    if(['quickclaw','custapberry'].includes(item)){
        const activation=side.activation ?? 'unknown';

        if(activation==='unknown'){
            return null;
        }

        if(activation==='active'){
            modifier+=1;
        }
    }

    return modifier;
}

function hasActivation(side){
    return ['quickclaw','custapberry'].includes(
        resolveGen4Effects(side).item
    ) && side.activation==='active';
}

function predictGen4ActionOrder({
    attacker,
    defender,
    trickRoom=false
}){
    validateSide(attacker);
    validateSide(defender);

    if(typeof trickRoom!=='boolean'){
        throw new Error('Invalid Trick Room state');
    }

    resolveGen4Effects(attacker);
    resolveGen4Effects(defender);

    const ap=attacker.priority ?? 0;
    const dp=defender.priority ?? 0;

    function result(firstChance,reason,speedEvidence=false){
        return {
            firstChance,
            reason,
            speedEvidence,
            attackerSpeed:attacker.speed,
            defenderSpeed:defender.speed,
            trickRoom
        };
    }

    if(ap!==dp){
        return result(
            ap>dp ? 1 : 0,
            'move-priority'
        );
    }

    const am=getOrderModifier(attacker);
    const dm=getOrderModifier(defender);

    if(am===null || dm===null){
        return result(
            null,
            'unknown-activation'
        );
    }

    const activated=
        hasActivation(attacker) ||
        hasActivation(defender);

    if(activated){
        if(am!==dm){
            return result(
                am>dm ? 1 : 0,
                'activation-priority'
            );
        }

        // Equal event priorities can depend on event
        // insertion and the original action queue.
        return result(
            null,
            'activation-tie-unvalidated'
        );
    }

    if(am!==0 || dm!==0){
        if(am!==dm){
            return result(
                am>dm ? 1 : 0,
                'forced-order'
            );
        }

        if(attacker.speed===defender.speed){
            return result(
                0.5,
                'shared-forced-order-tie'
            );
        }

        return result(
            attacker.speed<defender.speed ? 1 : 0,
            'shared-forced-order'
        );
    }

    if(attacker.speed===defender.speed){
        return result(0.5,'speed-tie',true);
    }

    const faster=attacker.speed>defender.speed;

    return result(
        (trickRoom ? !faster : faster) ? 1 : 0,
        'speed',
        true
    );
}

module.exports={
    getOrderModifier,
    predictGen4ActionOrder
};
