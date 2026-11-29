"use strict";

const {Dex}=require("pokemon-showdown");

const {
    getMoveProfile
}=require("./strategic_move_profile");

const dex=Dex.mod("gen4");

const HP_TYPES=Object.freeze([
    "Fighting","Flying","Poison","Ground",
    "Rock","Bug","Ghost","Steel",
    "Fire","Water","Grass","Electric",
    "Psychic","Ice","Dragon","Dark"
]);

const IV_ORDER=Object.freeze([
    "hp","atk","def","spe","spa","spd"
]);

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

function gyroBallPower(ownSpeed,enemySpeed) {
    integer(ownSpeed,1,1000000,"own speed");
    integer(enemySpeed,1,1000000,"enemy speed");

    return Math.min(
        150,
        Math.max(
            1,
            Math.floor(25*enemySpeed/ownSpeed)+1
        )
    );
}

function weightPower(weightKg) {
    if (
        !Number.isFinite(weightKg) ||
        weightKg<=0
    ) {
        throw new RangeError("Invalid target weight");
    }

    if (weightKg<10) return 20;
    if (weightKg<25) return 40;
    if (weightKg<50) return 60;
    if (weightKg<100) return 80;
    if (weightKg<200) return 100;

    return 120;
}

function hiddenPower(ivs) {
    if (
        !ivs ||
        typeof ivs!=="object" ||
        Array.isArray(ivs)
    ) {
        throw new TypeError("Missing IV configuration");
    }

    let typeBits=0;
    let powerBits=0;

    IV_ORDER.forEach((stat,index)=>{
        const iv=integer(
            ivs[stat],0,31,`${stat} IV`
        );

        typeBits+=(iv&1)*(2**index);

        powerBits+=
            ((iv>>1)&1)*(2**index);
    });

    return {
        type:HP_TYPES[
            Math.floor(typeBits*15/63)
        ],

        basePower:
            Math.floor(powerBits*40/63)+30
    };
}

function fixedDamage(moveId,level) {
    switch (moveId) {
        case "seismictoss":
        case "nightshade":
            return integer(
                level,1,100,"attacker level"
            );

        case "dragonrage":
            return 40;

        case "sonicboom":
            return 20;

        default:
            throw new Error(
                "Unsupported fixed damage move"
            );
    }
}

function resolveSpecialMove({
    move,
    ownSpeed,
    enemySpeed,
    enemyWeightKg,
    ivs,
    level
}) {
    const profile=getMoveProfile(move);
    const id=profile.id;

    let result;

    if (id==="gyroball") {
        result={
            kind:"variable_power",
            type:profile.type,
            basePower:gyroBallPower(
                ownSpeed,enemySpeed
            )
        };
    } else if (
        id==="grassknot" ||
        id==="lowkick"
    ) {
        result={
            kind:"variable_power",
            type:profile.type,
            basePower:weightPower(
                enemyWeightKg
            )
        };
    } else if (
        id.startsWith("hiddenpower")
    ) {
        const hp=hiddenPower(ivs);

        // Preserve the requested type before Dex alias
        // normalization removes the Hidden Power suffix.
        const requestedId=move.toLowerCase()
            .replace(/[^a-z0-9]/g,"");

        const expectedId=
            "hiddenpower"+hp.type.toLowerCase();

        if (
            requestedId!=="hiddenpower" &&
            requestedId!==expectedId
        ) {
            throw new Error(
                "Hidden Power type conflicts with IVs"
            );
        }

        result={
            kind:"hidden_power",
            ...hp
        };
    } else if (
        [
            "seismictoss",
            "nightshade",
            "dragonrage",
            "sonicboom"
        ].includes(id)
    ) {
        result={
            kind:"fixed_damage",
            type:profile.type,
            nominalDamage:fixedDamage(
                id,level
            )
        };
    } else {
        return {
            moveId:id,
            status:"unsupported",
            reason:"special_move_not_implemented",
            diagnosticOnly:true,
            executionAuthorized:false,
            formalEvidenceAuthorized:false
        };
    }

    return {
        moveId:id,
        moveName:profile.name,
        status:"resolved",
        ...result,

        damageCategory:
            id.startsWith("hiddenpower")
                ? "Special"
                : profile.damageCategory,

        accuracy:profile.accuracy,
        priority:profile.priority,

        damageCalculated:false,
        turnOutcomeCalculated:false,
        diagnosticOnly:true,
        executionAuthorized:false,
        formalEvidenceAuthorized:false
    };
}

module.exports=Object.freeze({
    gyroBallPower,
    weightPower,
    hiddenPower,
    fixedDamage,
    resolveSpecialMove
});
