'use strict';

function deferred(reason){
    return {
        ready:false,
        reason,
        distribution:null
    };
}

function buildDamageDistribution({
    rolls,
    mode=null
}={}){
    if(mode===null){
        return deferred('unknown-damage-mode');
    }

    if(!['single','fixed','immune'].includes(mode)){
        return deferred('unsupported-damage-mode');
    }

    if(!Array.isArray(rolls)||!rolls.length){
        return deferred('missing-damage-rolls');
    }

    if(!rolls.every(
        n=>Number.isSafeInteger(n)&&n>=0
    )){
        return deferred('invalid-damage-rolls');
    }

    if(mode==='single'&&rolls.length!==16){
        return deferred('unexpected-roll-count');
    }

    if(mode==='single'&&rolls.some(n=>n===0)){
        return deferred('unexpected-zero-damage');
    }

    if(mode==='fixed'&&(
        rolls[0]<=0||
        !rolls.every(n=>n===rolls[0])
    )){
        return deferred('invalid-fixed-damage');
    }

    if(mode==='immune'&&
       !rolls.every(n=>n===0)){
        return deferred('invalid-immunity');
    }

    const counts=new Map();

    for(const damage of rolls){
        counts.set(
            damage,
            (counts.get(damage)||0)+1
        );
    }

    const distribution=[...counts.entries()]
        .map(([damage,count])=>({
            damage,
            count,
            probability:count/rolls.length
        }))
        .sort((a,b)=>a.damage-b.damage);

    return {
        ready:true,
        reason:null,
        mode,
        rollCount:rolls.length,
        uniqueCount:distribution.length,
        min:distribution[0].damage,
        max:distribution.at(-1).damage,
        average:distribution.reduce(
            (sum,d)=>sum+d.damage*d.probability,
            0
        ),
        distribution
    };
}

function getDamageLikelihood(
    result,
    observedDamage,
    tolerance=0
){
    if(!Number.isSafeInteger(observedDamage)||
       observedDamage<0){
        throw new RangeError('Invalid observed damage');
    }

    if(!Number.isSafeInteger(tolerance)||
       tolerance<0){
        throw new RangeError('Invalid tolerance');
    }

    if(!result||result.ready!==true){
        return null;
    }

    const count=result.distribution
        .filter(d=>
            Math.abs(d.damage-observedDamage)
            <=tolerance
        )
        .reduce((sum,d)=>sum+d.count,0);

    return count/result.rollCount;
}

module.exports={
    buildDamageDistribution,
    getDamageLikelihood
};
