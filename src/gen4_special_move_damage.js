"use strict";

const {
    Generations,
    Pokemon,
    Move,
    Field,
    calculate
}=require("@smogon/calc");

const {Dex}=require("pokemon-showdown");

const {
    resolveSpecialMove
}=require("./gen4_special_move_power");

const gen=Generations.get(4);
const dex=Dex.mod("gen4");

const SUPPORTED=Object.freeze([
    "gyroball",
    "grassknot",
    "lowkick",
    "hiddenpower",
    "seismictoss",
    "nightshade",
    "dragonrage",
    "sonicboom"
]);

const STATS=Object.freeze([
    "hp","atk","def","spa","spd","spe"
]);

function isObject(value) {
    return value!==null &&
        typeof value==="object" &&
        !Array.isArray(value);
}

function integer(value,min,max,label) {
    if (
        !Number.isSafeInteger(value) ||
        value<min ||
        value>max
    ) {
        throw new RangeError(`Invalid ${label}`);
    }

    return value;
}

function toID(value) {
    return value.toLowerCase()
        .replace(/[^a-z0-9]/g,"");
}

function validatePokemon(input,label) {
    if (
        !isObject(input) ||
        typeof input.species!=="string" ||
        !input.species.trim() ||
        !isObject(input.config)
    ) {
        throw new TypeError(
            `Invalid ${label} configuration`
        );
    }

    const species=dex.species.get(input.species);

    if (
        !species.exists ||
        species.gen<1 ||
        species.gen>4 ||
        species.isNonstandard
    ) {
        throw new Error(
            `Invalid Gen 4 ${label} species`
        );
    }

    const config=input.config;

    integer(config.level,1,100,`${label} level`);

    if (Object.hasOwn(config,"curHP")) {
        integer(
            config.curHP,1,714,
            `${label} current HP`
        );
    }

    if (Object.hasOwn(config,"ivs")) {
        if (!isObject(config.ivs)) {
            throw new TypeError(
                `Invalid ${label} IV configuration`
            );
        }

        for (const [stat,value] of
            Object.entries(config.ivs)
        ) {
            if (!STATS.includes(stat)) {
                throw new Error(
                    `Unknown IV stat: ${stat}`
                );
            }

            integer(value,0,31,`${label} ${stat} IV`);
        }
    }

    if (Object.hasOwn(config,"evs")) {
        if (!isObject(config.evs)) {
            throw new TypeError(
                `Invalid ${label} EV configuration`
            );
        }

        let total=0;

        for (const [stat,value] of
            Object.entries(config.evs)
        ) {
            if (!STATS.includes(stat)) {
                throw new Error(
                    `Unknown EV stat: ${stat}`
                );
            }

            total+=integer(
                value,0,255,
                `${label} ${stat} EV`
            );
        }

        if (total>510) {
            throw new RangeError(
                `Invalid ${label} total EVs`
            );
        }
    }

    if (Object.hasOwn(config,"boosts")) {
        if (!isObject(config.boosts)) {
            throw new TypeError(
                `Invalid ${label} boosts`
            );
        }

        for (const [stat,value] of
            Object.entries(config.boosts)
        ) {
            if (
                !STATS.includes(stat) ||
                stat==="hp"
            ) {
                throw new Error(
                    `Unknown boost stat: ${stat}`
                );
            }

            integer(value,-6,6,`${label} ${stat} boost`);
        }
    }

    const pokemon=new Pokemon(
        gen,
        input.species,
        structuredClone(config)
    );

    integer(
        pokemon.maxHP(),1,714,
        `${label} maximum HP`
    );

    integer(
        pokemon.curHP(),1,pokemon.maxHP(),
        `${label} current HP`
    );

    if (
        Object.hasOwn(config,"curHP") &&
        config.curHP!==pokemon.curHP()
    ) {
        throw new RangeError(
            `Unresolved ${label} HP`
        );
    }

    return pokemon;
}

function normalizeDamage(damage) {
    const rolls=Array.isArray(damage)
        ? [...damage]
        : [damage];

    if (
        rolls.length<1 ||
        rolls.length>16 ||
        rolls.some(value=>
            !Number.isSafeInteger(value) ||
            value<0
        )
    ) {
        throw new Error(
            "Unsupported damage distribution"
        );
    }

    return rolls;
}

function unsupported(move,reason) {
    return {
        move,
        status:"unsupported",
        reason,
        diagnosticOnly:true,
        executionAuthorized:false,
        formalEvidenceAuthorized:false
    };
}

function predictSpecialDamage(input) {
    if (!isObject(input)) {
        throw new TypeError("Invalid damage input");
    }

    const {
        own,
        enemy,
        move,
        field={},
        effectiveSpeeds
    }=structuredClone(input);

    if (
        typeof move!=="string" ||
        !move.trim()
    ) {
        throw new TypeError("Invalid move");
    }

    const id=toID(move);

    if (
        !SUPPORTED.includes(id) &&
        !id.startsWith("hiddenpower")
    ) {
        return unsupported(
            move,
            "special_damage_not_implemented"
        );
    }

    const attacker=validatePokemon(
        own,"attacker"
    );

    const defender=validatePokemon(
        enemy,"defender"
    );

    if (!isObject(field)) {
        throw new TypeError("Invalid field");
    }

    const currentHP=defender.curHP();
    const maxHP=defender.maxHP();

    const resolution=resolveSpecialMove({
        move,
        ownSpeed:effectiveSpeeds?.own,
        enemySpeed:effectiveSpeeds?.enemy,
        enemyWeightKg:defender.weightkg,
        ivs:own.config.ivs,
        level:attacker.level
    });

    if (resolution.status!=="resolved") {
        return unsupported(
            move,
            resolution.reason
        );
    }

    let calcMove;
    let calculationMethod;

    if (id==="gyroball") {
        calcMove=new Move(gen,"Iron Head",{
            overrides:{
                basePower:resolution.basePower
            }
        });

        calculationMethod=
            "gyro_ball_fixed_power_proxy";

    } else if (id.startsWith("hiddenpower")) {

        const expectedId=
            "hiddenpower"+toID(resolution.type);

        if (
            id!=="hiddenpower" &&
            id!==expectedId
        ) {
            throw new Error(
                "Hidden Power type conflicts with IVs"
            );
        }

        calcMove=new Move(
            gen,
            `Hidden Power ${resolution.type}`,
            {
                overrides:{
                    basePower:resolution.basePower,
                    type:resolution.type
                }
            }
        );

        calculationMethod=
            "hidden_power_iv_override";

    } else {

        calcMove=new Move(
            gen,
            resolution.moveName
        );

        calculationMethod=
            resolution.kind==="fixed_damage"
                ? "native_fixed_damage"
                : "native_variable_power";
    }

    const result=calculate(
        gen,
        attacker,
        defender,
        calcMove,
        new Field(field)
    );

    const rolls=normalizeDamage(result.damage);

    if (resolution.kind==="fixed_damage") {
        if (
            rolls.some(value=>
                value!==0 &&
                value!==resolution.nominalDamage
            )
        ) {
            throw new Error(
                "Fixed damage result mismatch"
            );
        }
    }

    if (
        id==="gyroball" ||
        id.startsWith("hiddenpower")
    ) {
        if (
            result.move.bp!==resolution.basePower
        ) {
            throw new Error(
                "Resolved move power mismatch"
            );
        }

        if (result.move.type!==resolution.type) {
            throw new Error(
                "Resolved move type mismatch"
            );
        }
    }

    const hpLossRolls=rolls.map(
        value=>Math.min(currentHP,value)
    );

    return {
        status:"evaluated",
        moveId:resolution.moveId,
        moveName:resolution.moveName,
        type:resolution.type,
        damageCategory:resolution.damageCategory,

        basePower:resolution.basePower??null,
        nominalDamage:resolution.nominalDamage??null,

        calculationMethod,
        currentHP,
        maxHP,
        rolls,
        hpLossRolls,

        minDamage:Math.min(...rolls),
        maxDamage:Math.max(...rolls),

        minHPLoss:Math.min(...hpLossRolls),
        maxHPLoss:Math.max(...hpLossRolls),

        zeroDamage:rolls.every(value=>value===0),

        koChanceOnHit:
            rolls.filter(value=>value>=currentHP)
                .length/rolls.length,

        accuracy:resolution.accuracy,
        priority:resolution.priority,

        speedSource:id==="gyroball"
            ? "caller_supplied_effective_speed"
            : null,

        damageCalculated:true,
        turnOutcomeCalculated:false,

        mechanicsCoverage:"conditional_damage_only",
        diagnosticOnly:true,
        executionAuthorized:false,
        formalEvidenceAuthorized:false
    };
}

module.exports=Object.freeze({
    SUPPORTED,
    predictSpecialDamage
});
