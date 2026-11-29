'use strict';

const {
    resolveHistoricalDamageContext
}=require('./gen4_historical_damage_context');

const {
    predictObservedDamage
}=require('./gen4_observed_damage');

const {
    getDamageLikelihood
}=require('./gen4_damage_distribution');

const {
    displayHP
}=require('./hp_inference');

function updateHistoricalDamage({
    builds,
    own,
    snapshot,
    direction,
    move,
    observedDamage,
    before,
    after,
    hpMode='percent-ceil',
    itemContinuityConfirmed=false,
    abilityContinuityConfirmed=false,
    attackerEffects={},
    defenderEffects={},
    fieldContext={},
    critical=null,
    completeContext=false,
    candidateCoverageConfirmed=false,
    reliability=0.95,
    maxEvaluations=20000
}={}){
    if(!Array.isArray(builds)||!builds.length){
        throw new Error('No enemy builds');
    }

    if(!['received','dealt'].includes(direction)){
        throw new Error('Invalid damage direction');
    }

    if(!Number.isFinite(reliability)||
       reliability<0||reliability>1){
        throw new Error('Invalid reliability');
    }

    if(!Number.isSafeInteger(maxEvaluations)||
       maxEvaluations<1){
        throw new Error('Invalid evaluation budget');
    }

    if(typeof candidateCoverageConfirmed!=='boolean'){
        throw new Error('Invalid candidate coverage');
    }

    if(direction==='received'){
        if(!Number.isSafeInteger(observedDamage)||
           observedDamage<=0){
            throw new Error('Invalid observed damage');
        }
    }else{
        if(!Number.isInteger(before)||
           !Number.isInteger(after)||
           before>100||after<=0||
           before<=after){
            throw new Error('Invalid HP transition');
        }
    }

    const prior=structuredClone(builds);
    const ids=new Set();

    for(const b of prior){
        if(typeof b.candidateId!=='string'||
           !b.candidateId||
           ids.has(b.candidateId)){
            throw new Error('Invalid candidate identity');
        }

        ids.add(b.candidateId);

        if(!Number.isFinite(b.probability)||
           b.probability<0){
            throw new Error('Invalid probability');
        }
    }

    const total=prior.reduce(
        (sum,b)=>sum+b.probability,0
    );

    if(!Number.isFinite(total)||total<=0){
        throw new Error('Invalid prior mass');
    }

    let evaluations=0;
    const diagnostics=[];

    function defer(reason){
        return {
            deferred:true,
            contradiction:false,
            reason,
            evidence:null,
            evaluations,
            diagnostics,
            builds:prior
        };
    }

    if(reliability===0){
        return defer('zero-observation-reliability');
    }

    if(!candidateCoverageConfirmed){
        return defer('candidate-coverage-unconfirmed');
    }

    if(completeContext!==true){
        return defer('incomplete-damage-context');
    }

    if(!snapshot||!own){
        return defer('missing-historical-context');
    }

    if(direction==='dealt'&&hpMode!=='percent-ceil'){
        return defer('unsupported-dealt-hp-mode');
    }

    if(direction==='dealt'){
        const percent=typeof snapshot.hp==='number'
            ? snapshot.hp
            : snapshot.hp?.percent;

        if(percent!==before){
            return defer('historical-hp-mismatch');
        }
    }

    const prepared=[];
    let requiredEvaluations=0;

    for(const build of prior){
        if(build.probability===0) continue;

        const context=resolveHistoricalDamageContext({
            build,
            snapshot,
            hpMode,
            itemContinuityConfirmed,
            abilityContinuityConfirmed
        });

        if(!context.ready){
            diagnostics.push({
                candidateId:build.candidateId,
                ready:false,
                reasons:context.reasons
            });

            return defer('unresolved-historical-candidate');
        }

        requiredEvaluations+=context.configs.length;

        if(requiredEvaluations>maxEvaluations){
            return defer('damage-evaluation-limit');
        }

        prepared.push({build,context});
    }

    const updated=prior.filter(
        b=>b.probability===0
    );

    for(const {build,context} of prepared){
        let matchRate=0;
        let predictedMin=Infinity;
        let predictedMax=0;

        const hpDiagnostics=[];

        for(const config of context.configs){
            const result=predictObservedDamage({
                attacker:direction==='received'
                    ? config
                    : own,
                defender:direction==='received'
                    ? own
                    : config,
                move,
                attackerEffects,
                defenderEffects,
                fieldContext,
                critical,
                completeContext
            });

            evaluations++;

            if(!result.ready){
                diagnostics.push({
                    candidateId:build.candidateId,
                    ready:false,
                    reasons:result.reasons
                });

                return defer('unresolved-damage-candidate');
            }

            const rolls=result.prediction.rolls;

            if(!Array.isArray(rolls)||!rolls.length||
               rolls.some(d=>
                   !Number.isSafeInteger(d)||d<0
               )){
                return defer('invalid-damage-rolls');
            }

            let rate;

            if(direction==='received'){
                rate=getDamageLikelihood(
                    result.distribution,
                    observedDamage,
                    0
                );
            }else{
                const matches=rolls.filter(d=>{
                    const remaining=Math.max(
                        0,config.curHP-d
                    );

                    return displayHP(
                        remaining,build.maxHP
                    )===after;
                }).length;

                rate=matches/rolls.length;
            }

            if(!Number.isFinite(rate)||
               rate<0||rate>1){
                return defer('invalid-damage-likelihood');
            }

            matchRate+=rate/context.configs.length;

            predictedMin=Math.min(
                predictedMin,...rolls
            );

            predictedMax=Math.max(
                predictedMax,...rolls
            );

            hpDiagnostics.push({
                hp:config.curHP,
                matchRate:rate
            });
        }

        const noise=direction==='received'
            ? 1/16
            : 1/100;

        const likelihood=
            reliability*matchRate+
            (1-reliability)*noise;

        diagnostics.push({
            candidateId:build.candidateId,
            ready:true,
            hpCount:context.configs.length,
            hpDiagnostics,
            predictedMin,
            predictedMax,
            matchRate,
            likelihood
        });

        updated.push({
            ...build,
            previousProbability:build.probability,
            probability:
                build.probability/total*likelihood,
            matchRate,
            likelihood
        });
    }

    const evidence=updated.reduce(
        (sum,b)=>sum+b.probability,0
    );

    if(!diagnostics.some(
        d=>d.ready&&d.matchRate>0
    )||evidence<=0){
        return {
            deferred:false,
            contradiction:true,
            reason:'no-matching-damage',
            evidence,
            evaluations,
            diagnostics,
            builds:prior
        };
    }

    return {
        deferred:false,
        contradiction:false,
        reason:null,
        evidence,
        evaluations,
        diagnostics,
        builds:updated.map(b=>({
            ...b,
            probability:b.probability/evidence
        })).sort(
            (a,b)=>b.probability-a.probability
        )
    };
}

module.exports={updateHistoricalDamage};
