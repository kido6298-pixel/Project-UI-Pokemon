'use strict';

const WEATHER=new Map([
    ['',undefined],
    ['none',undefined],
    ['sun','Sun'],
    ['sunnyday','Sun'],
    ['rain','Rain'],
    ['raindance','Rain'],
    ['sand','Sand'],
    ['sandstorm','Sand'],
    ['hail','Hail']
]);

function normalize(value){
    return value.toLowerCase()
        .replace(/[^a-z0-9]/g,'');
}

function resolveDamageFieldContext({
    weather=null,
    reflect=null,
    lightScreen=null,
    gravity=null,
    trickRoom=null
}={}){
    const reasons=[];

    let weatherName;

    if(weather===null){
        reasons.push('unknown-weather');
    }else if(typeof weather!=='string'){
        throw new TypeError('Invalid weather');
    }else{
        const id=normalize(weather);

        if(!WEATHER.has(id)){
            reasons.push('unsupported-weather');
        }else{
            weatherName=WEATHER.get(id);
        }
    }

    for(const [name,value] of [
        ['reflect',reflect],
        ['light-screen',lightScreen],
        ['gravity',gravity],
        ['trick-room',trickRoom]
    ]){
        if(value===null){
            reasons.push('unknown-'+name);
        }else if(typeof value!=='boolean'){
            throw new TypeError(
                'Invalid field flag: '+name
            );
        }
    }

    if(reasons.length){
        return {
            ready:false,
            reasons,
            field:null
        };
    }

    const field={
        gameType:'Singles',
        isGravity:gravity,
        isTrickRoom:trickRoom,
        defenderSide:{
            isReflect:reflect,
            isLightScreen:lightScreen
        }
    };

    if(weatherName!==undefined){
        field.weather=weatherName;
    }

    return {
        ready:true,
        reasons:[],
        field
    };
}

module.exports={resolveDamageFieldContext};
