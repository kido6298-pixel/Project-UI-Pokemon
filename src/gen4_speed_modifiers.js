'use strict';

const {
    resolveGen4Effects
}=require('./gen4_effect_suppression');

const HALF_SPEED_ITEMS = new Set([
    'ironball',
    'machobrace',
    'powerweight',
    'powerbracer',
    'powerbelt',
    'powerlens',
    'powerband',
    'poweranklet'
]);

function toID(value){
    return String(value ?? '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g,'');
}

function roundHalfDown(value){
    const rounded=Math.ceil(value - 0.5);
    return rounded===0 ? 0 : rounded;
}

function calculateGen4Speed({
    baseSpeed,
    boost=0,
    ability='',
    item='',
    status='',
    weather='',
    weatherSuppressed=false,
    tailwind=false,
    slowStartActive=false,
    unburdenActive=false,
    embargo=false,
    gastroacid=false
}){
    if(!Number.isInteger(baseSpeed) || baseSpeed<1){
        throw new Error('Invalid base speed');
    }

    if(!Number.isInteger(boost) || boost<-6 || boost>6){
        throw new Error('Invalid speed boost');
    }

    const effects=resolveGen4Effects({
        ability,item,embargo,gastroacid
    });

    ability=effects.ability;
    item=effects.item;
    item=toID(item);
    status=toID(status);
    weather=toID(weather);

    for(const value of [
        weatherSuppressed,
        tailwind,
        slowStartActive,
        unburdenActive
    ]){
        if(typeof value!=='boolean'){
            throw new Error('Invalid speed context flag');
        }
    }

    if(weatherSuppressed ||
       ability==='cloudnine' ||
       ability==='airlock'){
        weather='';
    }

    const boostedSpeed=Math.floor(
        baseSpeed * (boost>=0
            ? (2+boost)/2
            : 2/(2-boost))
    );

    let modifier=1;

    if(item==='choicescarf'){
        modifier*=1.5;
    }

    if(HALF_SPEED_ITEMS.has(item)){
        modifier*=0.5;
    }

    if(ability==='quickfeet' && status){
        modifier*=1.5;
    }

    if(status==='par' && ability!=='quickfeet'){
        modifier*=0.25;
    }

    if(ability==='swiftswim' &&
       ['rain','raindance'].includes(weather)){
        modifier*=2;
    }

    if(ability==='chlorophyll' &&
       ['sun','sunnyday'].includes(weather)){
        modifier*=2;
    }

    if(tailwind){
        modifier*=2;
    }

    if(ability==='slowstart' && slowStartActive){
        modifier*=0.5;
    }

    if(ability==='unburden' && unburdenActive &&
       !effects.heldItem){
        modifier*=2;
    }

    const speed=roundHalfDown(
        boostedSpeed*modifier
    );

    return {
        baseSpeed,
        boost,
        boostedSpeed,
        modifier,
        speed
    };
}

module.exports={
    calculateGen4Speed,
    roundHalfDown
};
