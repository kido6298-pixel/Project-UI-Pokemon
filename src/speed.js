const { Generations, Pokemon } = require('@smogon/calc');

const gen = Generations.get(4);

const {
    calculateGen4Speed
}=require('./gen4_speed_modifiers');

const {
    predictGen4ActionOrder
}=require('./gen4_action_order');

function buildGen4SpeedInput(config,context={}){
    const {species,...options}=config;

    const pokemon=new Pokemon(gen,species,{
        level:50,
        ...options
    });

    return {
        ...context,
        baseSpeed:pokemon.rawStats.spe,
        boost:pokemon.boosts.spe || 0,
        ability:pokemon.ability || '',
        item:pokemon.item || '',
        status:pokemon.status || ''
    };
}

function effectiveSpeedGen4(config,context={}){
    return calculateGen4Speed(
        buildGen4SpeedInput(config,context)
    ).speed;
}

function predictOrderGen4({
    attacker,
    defender,
    attackerPriority=0,
    defenderPriority=0,
    trickRoom=false,
    attackerContext={},
    defenderContext={}
}){
    const a=buildGen4SpeedInput(
        attacker,attackerContext
    );

    const d=buildGen4SpeedInput(
        defender,defenderContext
    );

    const attackerSpeed=calculateGen4Speed(a).speed;
    const defenderSpeed=calculateGen4Speed(d).speed;

    const result=predictGen4ActionOrder({
        attacker:{
            ...a,
            speed:attackerSpeed,
            priority:attackerPriority
        },
        defender:{
            ...d,
            speed:defenderSpeed,
            priority:defenderPriority
        },
        trickRoom
    });

    return {
        ...result,
        speedTie:attackerSpeed===defenderSpeed
    };
}

function effectiveSpeed(config) {
    const {
        species,
        ...options
    } = config;

    const pokemon = new Pokemon(gen, species, {
        level: 50,
        ...options
    });

    let speed = pokemon.rawStats.spe;
    const boost = pokemon.boosts.spe || 0;

    speed = Math.floor(
        speed * (boost >= 0
            ? (2 + boost) / 2
            : 2 / (2 - boost))
    );

    if (pokemon.item === 'Choice Scarf') {
        speed = Math.floor(speed * 1.5);
    }

    if (pokemon.status === 'par' &&
        pokemon.ability !== 'Quick Feet') {
        speed = Math.floor(speed / 4);
    }

    if (pokemon.ability === 'Quick Feet' &&
        pokemon.status) {
        speed = Math.floor(speed * 1.5);
    }

    return Math.max(1, speed);
}

function predictOrder({
    attacker,
    defender,
    attackerPriority = 0,
    defenderPriority = 0,
    trickRoom = false,
    mechanics = 'legacy',
    attackerContext = {},
    defenderContext = {}
}) {
    if(mechanics==='gen4'){
        return predictOrderGen4({
            attacker,
            defender,
            attackerPriority,
            defenderPriority,
            trickRoom,
            attackerContext,
            defenderContext
        });
    }

    if(mechanics!=='legacy'){
        throw new Error('Unknown order mechanics');
    }

    const attackerSpeed = effectiveSpeed(attacker);
    const defenderSpeed = effectiveSpeed(defender);

    let firstChance;

    if (attackerPriority !== defenderPriority) {
        firstChance =
            attackerPriority > defenderPriority ? 1 : 0;
    } else if (attackerSpeed === defenderSpeed) {
        firstChance = 0.5;
    } else {
        firstChance = (
            trickRoom
                ? attackerSpeed < defenderSpeed
                : attackerSpeed > defenderSpeed
        ) ? 1 : 0;
    }

    return {
        attackerSpeed,
        defenderSpeed,
        firstChance,
        speedTie: attackerSpeed === defenderSpeed,
        trickRoom
    };
}

function predictOrderScenarios({
    attacker,
    defender,
    scenarios,
    ...options
}) {
    return scenarios.map(scenario => ({
        name: scenario.name,
        ...predictOrder({
            ...options,
            attacker,
            defender: {
                ...defender,
                ...scenario.options
            }
        })
    }));
}

module.exports = {
    effectiveSpeed,
    effectiveSpeedGen4,
    predictOrderGen4,
    predictOrder,
    predictOrderScenarios
};
