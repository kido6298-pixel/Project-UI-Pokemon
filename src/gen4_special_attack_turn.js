"use strict";

const {Dex}=require("pokemon-showdown");
const {predictDamage}=require("./damage");
const {predictOrderGen4}=require("./speed");
const {isSimpleAttack}=require("./move_candidates");

const {
    SUPPORTED
}=require("./gen4_special_move_damage");

const {
    predictSpecialDamageWithSpeed
}=require("./gen4_special_move_speed");

const {
    evaluateAttackTurn
}=require("./attack_turn_fast");

const dex=Dex.mod("gen4");

const FLAGS=Object.freeze({
    diagnosticOnly:true,
    executionAuthorized:false,
    formalEvidenceAuthorized:false,
    productionSelectionAuthorized:false
});

function isObject(value){
    return value!==null &&
        typeof value==="object" &&
        !Array.isArray(value);
}

function toID(value){
    return String(value).toLowerCase()
        .replace(/[^a-z0-9]/g,"");
}

function held(reason,details={}){
    return {
        status:"held",
        reason,
        ...details,
        turnOutcomeCalculated:false,
        ...FLAGS
    };
}

function flatPokemon(pokemon){
    if(
        !isObject(pokemon) ||
        typeof pokemon.species!=="string" ||
        !isObject(pokemon.config)
    ){
        throw new TypeError("Invalid Pokemon");
    }

    if(Object.hasOwn(pokemon.config,"species")){
        throw new Error("Conflicting species");
    }

    const species=dex.species.get(pokemon.species);

    if(!species.exists || species.gen>4){
        throw new Error("Invalid Gen 4 species");
    }

    if(
        !Number.isSafeInteger(pokemon.config.level) ||
        pokemon.config.level<1 ||
        pokemon.config.level>100
    ){
        throw new RangeError("Invalid level");
    }

    if(Object.hasOwn(pokemon.config,"curHP")){
        const hp=pokemon.config.curHP;

        if(!Number.isSafeInteger(hp) || hp<1 || hp>714){
            throw new RangeError("Invalid current HP");
        }
    }

    return {
        ...pokemon.config,
        species:pokemon.species
    };
}

function moveProfile(name){
    if(typeof name!=="string" || !name.trim()){
        throw new TypeError("Invalid move name");
    }

    const move=dex.moves.get(name);
    const id=toID(name);

    if(!move.exists || move.gen>4){
        return null;
    }

    if(
        SUPPORTED.includes(id) ||
        id.startsWith("hiddenpower")
    ){
        return {
            name,
            move,
            special:true
        };
    }

    if(isSimpleAttack(move)){
        return {
            name,
            move,
            special:false
        };
    }

    return null;
}

function validateContext(context){
    if(!isObject(context)){
        throw new TypeError("Invalid speed context");
    }

    const allowed=[
        "weather",
        "weatherSuppressed",
        "tailwind",
        "slowStartActive",
        "unburdenActive",
        "embargo",
        "gastroacid"
    ];

    for(const [key,value] of Object.entries(context)){
        if(!allowed.includes(key)){
            throw new Error(
                `Unsupported speed context: ${key}`
            );
        }

        if(key==="weather"){
            if(typeof value!=="string"){
                throw new TypeError("Invalid weather");
            }
        }else if(typeof value!=="boolean"){
            throw new TypeError(
                `Invalid speed flag: ${key}`
            );
        }
    }
}

function validateActivation(value){
    if(
        value!==undefined &&
        !["active","inactive","unknown"].includes(value)
    ){
        throw new Error("Invalid activation");
    }
}

function mergeWeather(
    own,enemy,
    ownContext,enemyContext,
    attackField,defenseField
){
    const values=[
        ownContext.weather,
        enemyContext.weather,
        attackField.weather,
        defenseField.weather
    ].filter(value=>value!==undefined);

    if(values.some(value=>typeof value!=="string")){
        throw new TypeError("Invalid field weather");
    }

    if(new Set(values).size>1){
        throw new Error("Conflicting weather contexts");
    }

    const weather=values[0];

    if(weather!==undefined){
        ownContext.weather=weather;
        enemyContext.weather=weather;
        attackField.weather=weather;
        defenseField.weather=weather;
    }

    const suppressed=
        ownContext.weatherSuppressed===true ||
        enemyContext.weatherSuppressed===true ||
        [
            [own,ownContext],
            [enemy,enemyContext]
        ].some(([pokemon,context])=>
            !context.gastroacid &&
            ["cloudnine","airlock"].includes(
                toID(pokemon.config.ability??"")
            )
        );

    ownContext.weatherSuppressed=suppressed;
    enemyContext.weatherSuppressed=suppressed;
}

function accuracy(move){
    const value=move.accuracy===true
        ? 1
        : move.accuracy/100;

    if(
        !Number.isFinite(value) ||
        value<0 ||
        value>1
    ){
        throw new Error("Invalid move accuracy");
    }

    return value;
}

function validateDamage(result,defender){
    if(
        !result ||
        !Array.isArray(result.rolls) ||
        result.rolls.length<1 ||
        result.rolls.length>16 ||
        result.rolls.some(value=>
            !Number.isSafeInteger(value) ||
            value<0
        )
    ){
        throw new Error("Invalid damage distribution");
    }

    if(
        !Number.isSafeInteger(result.currentHP) ||
        !Number.isSafeInteger(result.maxHP) ||
        result.currentHP<1 ||
        result.currentHP>result.maxHP ||
        result.maxHP>714
    ){
        throw new Error("Invalid damage HP");
    }

    if(
        Object.hasOwn(defender.config,"curHP") &&
        defender.config.curHP!==result.currentHP
    ){
        throw new Error("Damage HP mismatch");
    }
}

function damageFor({
    attacker,defender,profile,field,
    attackerContext,defenderContext
}){
    if(profile.special){
        return predictSpecialDamageWithSpeed({
            own:attacker,
            enemy:defender,
            move:profile.name,
            field,
            ownSpeedContext:attackerContext,
            enemySpeedContext:defenderContext
        });
    }

    return predictDamage({
        attacker:flatPokemon(attacker),
        defender:flatPokemon(defender),
        move:profile.move.name,
        field
    });
}

function predictSpecialAttackTurn(input){
    if(!isObject(input)){
        throw new TypeError("Invalid turn input");
    }

    for(const key of [
        "calculations",
        "effectiveSpeeds",
        "firstChance",
        "ownRolls",
        "enemyRolls"
    ]){
        if(Object.hasOwn(input,key)){
            throw new Error(
                `External calculation override: ${key}`
            );
        }
    }

    const {
        own,
        enemy,
        ownMove,
        enemyMove,
        attackField={},
        defenseField={},
        ownSpeedContext={},
        enemySpeedContext={},
        ownActivation,
        enemyActivation,
        trickRoom=false,
        residualContext
    }=structuredClone(input);

    const ownFlat=flatPokemon(own);
    const enemyFlat=flatPokemon(enemy);

    if(typeof trickRoom!=="boolean"){
        throw new TypeError("Invalid Trick Room");
    }

    if(
        !isObject(attackField) ||
        !isObject(defenseField)
    ){
        throw new TypeError("Invalid field");
    }

    validateContext(ownSpeedContext);
    validateContext(enemySpeedContext);

    validateActivation(ownActivation);
    validateActivation(enemyActivation);

    const attack=moveProfile(ownMove);
    const counter=moveProfile(enemyMove);

    if(!attack || !counter){
        return held("unsupported_move",{
            ownMove,
            enemyMove
        });
    }

    mergeWeather(
        own,enemy,
        ownSpeedContext,enemySpeedContext,
        attackField,defenseField
    );

    const order=predictOrderGen4({
        attacker:ownFlat,
        defender:enemyFlat,
        attackerPriority:attack.move.priority,
        defenderPriority:counter.move.priority,
        attackerContext:{
            ...ownSpeedContext,
            activation:ownActivation
        },
        defenderContext:{
            ...enemySpeedContext,
            activation:enemyActivation
        },
        trickRoom
    });

    if(order.firstChance===null){
        return held("unresolved_action_order",{
            ownMove,
            enemyMove,
            order
        });
    }

    if(
        !Number.isFinite(order.firstChance) ||
        order.firstChance<0 ||
        order.firstChance>1
    ){
        throw new Error("Invalid action order");
    }

    const outgoing=damageFor({
        attacker:own,
        defender:enemy,
        profile:attack,
        field:attackField,
        attackerContext:ownSpeedContext,
        defenderContext:enemySpeedContext
    });

    const incoming=damageFor({
        attacker:enemy,
        defender:own,
        profile:counter,
        field:defenseField,
        attackerContext:enemySpeedContext,
        defenderContext:ownSpeedContext
    });

    if(
        outgoing.status==="unsupported" ||
        incoming.status==="unsupported"
    ){
        return held("unsupported_damage");
    }

    validateDamage(outgoing,enemy);
    validateDamage(incoming,own);

    for(const [damage,a,d] of [
        [
            outgoing,
            order.attackerSpeed,
            order.defenderSpeed
        ],
        [
            incoming,
            order.defenderSpeed,
            order.attackerSpeed
        ]
    ]){
        if(damage.effectiveSpeeds){
            if(
                damage.effectiveSpeeds.own!==a ||
                damage.effectiveSpeeds.enemy!==d
            ){
                throw new Error(
                    "Damage and order speed mismatch"
                );
            }
        }
    }

    const result=evaluateAttackTurn({
        own:{
            species:own.species,
            currentHP:incoming.currentHP,
            maxHP:incoming.maxHP,
            status:own.config.status,
            ability:ownSpeedContext.gastroacid
                ? ""
                : own.config.ability
        },
        enemy:{
            species:enemy.species,
            currentHP:outgoing.currentHP,
            maxHP:outgoing.maxHP,
            status:enemy.config.status,
            ability:enemySpeedContext.gastroacid
                ? ""
                : enemy.config.ability
        },
        ownRolls:outgoing.rolls,
        enemyRolls:incoming.rolls,
        ownAccuracy:accuracy(attack.move),
        enemyAccuracy:accuracy(counter.move),
        firstChance:order.firstChance,
        residualContext
    });

    if(
        !Number.isFinite(result.probabilitySum) ||
        Math.abs(result.probabilitySum-1)>1e-9
    ){
        throw new Error("Invalid turn probability");
    }

    return {
        ...result,
        status:"evaluated",
        ownMove:attack.name,
        enemyMove:counter.name,
        outgoing,
        incoming,
        order,
        attackCombination:
            `${attack.special?"special":"simple"}_`+
            `${counter.special?"special":"simple"}`,
        residualMode:residualContext===undefined
            ? "legacy_compatibility"
            : "explicit_context",
        mechanicsCoverage:"conditional_attack_exchange",
        turnOutcomeCalculated:true,
        ...FLAGS
    };
}

module.exports=Object.freeze({
    predictSpecialAttackTurn
});
