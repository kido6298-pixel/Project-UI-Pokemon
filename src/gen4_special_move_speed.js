"use strict";

const {
    effectiveSpeedGen4
}=require("./speed");

const {
    predictSpecialDamage
}=require("./gen4_special_move_damage");

const CONTEXT_FLAGS=Object.freeze([
    "weatherSuppressed",
    "tailwind",
    "slowStartActive",
    "unburdenActive",
    "embargo",
    "gastroacid"
]);

function isObject(value){
    return value!==null &&
        typeof value==="object" &&
        !Array.isArray(value);
}

function validateContext(context){
    if(!isObject(context)){
        throw new TypeError("Invalid speed context");
    }

    for(const [key,value] of Object.entries(context)){
        if(key==="weather"){
            if(typeof value!=="string"){
                throw new TypeError("Invalid weather");
            }
        }else if(CONTEXT_FLAGS.includes(key)){
            if(typeof value!=="boolean"){
                throw new TypeError(
                    `Invalid context flag: ${key}`
                );
            }
        }else{
            throw new Error(
                `Unsupported speed context: ${key}`
            );
        }
    }

    return context;
}

function speedConfig(pokemon){
    if(
        !isObject(pokemon) ||
        typeof pokemon.species!=="string" ||
        !isObject(pokemon.config)
    ){
        throw new TypeError(
            "Invalid Pokemon configuration"
        );
    }

    if(
        !Number.isSafeInteger(pokemon.config.level) ||
        pokemon.config.level<1 ||
        pokemon.config.level>100
    ){
        throw new RangeError("Invalid Pokemon level");
    }

    if(Object.hasOwn(pokemon.config,"species")){
        throw new Error("Conflicting species configuration");
    }

    return {
        ...pokemon.config,
        species:pokemon.species
    };
}

function resolveEffectiveSpeeds(input){
    if(!isObject(input)){
        throw new TypeError("Invalid speed input");
    }

    const {
        own,
        enemy,
        ownSpeedContext={},
        enemySpeedContext={}
    }=structuredClone(input);

    const ownSpeed=effectiveSpeedGen4(
        speedConfig(own),
        validateContext(ownSpeedContext)
    );

    const enemySpeed=effectiveSpeedGen4(
        speedConfig(enemy),
        validateContext(enemySpeedContext)
    );

    for(const speed of [ownSpeed,enemySpeed]){
        if(!Number.isSafeInteger(speed) || speed<1){
            throw new RangeError(
                "Unresolved positive effective speed"
            );
        }
    }

    return {
        own:ownSpeed,
        enemy:enemySpeed
    };
}

function predictSpecialDamageWithSpeed(input){
    if(!isObject(input)){
        throw new TypeError("Invalid damage input");
    }

    const data=structuredClone(input);

    if(Object.hasOwn(data,"effectiveSpeeds")){
        throw new Error(
            "Caller-supplied speed override prohibited"
        );
    }

    if(typeof data.move!=="string"){
        throw new TypeError("Invalid move");
    }

    const id=data.move.toLowerCase()
        .replace(/[^a-z0-9]/g,"");

    if(id!=="gyroball"){
        return predictSpecialDamage(data);
    }

    const ownContext=validateContext(
        data.ownSpeedContext??{}
    );

    const enemyContext=validateContext(
        data.enemySpeedContext??{}
    );

    const fieldWeather=data.field?.weather;

    if(fieldWeather!==undefined){
        for(const context of [ownContext,enemyContext]){
            if(
                context.weather!==undefined &&
                context.weather!==fieldWeather
            ){
                throw new Error(
                    "Conflicting field weather"
                );
            }

            context.weather=fieldWeather;
        }
    }

    const weatherSuppressed=
        ownContext.weatherSuppressed===true ||
        enemyContext.weatherSuppressed===true ||
        [
            [data.own,ownContext],
            [data.enemy,enemyContext]
        ].some(([pokemon,context])=>{
            const ability=String(
                pokemon?.config?.ability??""
            ).toLowerCase().replace(/[^a-z0-9]/g,"");

            return !context.gastroacid &&
                ["cloudnine","airlock"].includes(ability);
        });

    ownContext.weatherSuppressed=weatherSuppressed;
    enemyContext.weatherSuppressed=weatherSuppressed;

    const effectiveSpeeds=resolveEffectiveSpeeds({
        own:data.own,
        enemy:data.enemy,
        ownSpeedContext:ownContext,
        enemySpeedContext:enemyContext
    });

    const result=predictSpecialDamage({
        ...data,
        effectiveSpeeds
    });

    if(result.status!=="evaluated"){
        return result;
    }

    return {
        ...result,
        effectiveSpeeds,
        speedSource:"gen4_speed_adapter",
        speedContextSource:"caller_supplied_context",
        turnOutcomeCalculated:false,
        diagnosticOnly:true,
        executionAuthorized:false,
        formalEvidenceAuthorized:false
    };
}

module.exports=Object.freeze({
    resolveEffectiveSpeeds,
    predictSpecialDamageWithSpeed
});
