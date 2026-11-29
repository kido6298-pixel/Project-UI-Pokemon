'use strict';

function isObject(value){
    return value!==null &&
        typeof value==='object' &&
        !Array.isArray(value);
}

function isPositiveInteger(value){
    return Number.isSafeInteger(value) &&
        value>0;
}

/**
 * Convert an observed live damage event into a
 * conservative historical inference input.
 *
 * This builder does not certify observation coverage,
 * historical continuity or complete damage context.
 *
 * No current opponent state is used to fill missing
 * historical information.
 */
function buildLiveHistoricalInput({event}={}){

    if(!isObject(event)){
        return null;
    }

    if(!['damage','dealtDamage'].includes(event.type)){
        return null;
    }

    if(typeof event.id!=='string' ||
       !event.id.trim()){
        return null;
    }

    if(typeof event.move!=='string' ||
       !event.move.trim()){
        return null;
    }

    const context=event.context;

    if(!isObject(context) ||
       !isObject(context.own)){
        return null;
    }

    const historical=context.historical;

    if(!isObject(historical) ||
       !isPositiveInteger(historical.sequence) ||
       !isObject(historical.snapshot)){
        return null;
    }

    const snapshot=historical.snapshot;

    const options={
        mechanics:'gen4-historical',
        own:structuredClone(context.own),
        snapshot:structuredClone(snapshot),

        hpMode:'percent-ceil',

        itemContinuityConfirmed:false,
        abilityContinuityConfirmed:false,

        completeContext:false,
        candidateCoverageConfirmed:false,

        reliability:0.90
    };

    if(event.type==='damage'){

        if(!isPositiveInteger(event.damage)){
            return null;
        }

        options.enemyMove=event.move;
        options.observedDamage=event.damage;

    }else{

        if(event.maxHP!==100 ||
           !Number.isSafeInteger(event.beforeHP) ||
           !Number.isSafeInteger(event.afterHP) ||
           event.beforeHP>100 ||
           event.afterHP<=0 ||
           event.beforeHP<=event.afterHP){
            return null;
        }

        options.ownMove=event.move;
        options.before=event.beforeHP;
        options.after=event.afterHP;
    }

    return {
        type:event.type,
        eventId:event.id,
        historicalSequence:historical.sequence,
        options,

        diagnosticOnly:true,

        unresolvedReasons:[
            'candidate-coverage-unconfirmed',
            'complete-context-unconfirmed',
            'item-continuity-unconfirmed',
            'ability-continuity-unconfirmed'
        ]
    };
}

module.exports={
    buildLiveHistoricalInput
};
