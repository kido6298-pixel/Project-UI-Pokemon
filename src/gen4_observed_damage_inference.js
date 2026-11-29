'use strict';

const {
    predictObservedDamage
}=require('./gen4_observed_damage');

const {
    getDamageLikelihood
}=require('./gen4_damage_distribution');

function updateBuildsFromObservedDamage({
    builds,
    own,
    enemyMove,
    observedDamage,
    attackerEffects={},
    defenderEffects={},
    fieldContext={},
    critical=null,
    completeContext=false,
    candidateCoverageConfirmed=false,
    tolerance=0,
    reliability=0.95
}={}){
    if(!Array.isArray(builds)||!builds.length){
        throw new Error('No enemy builds');
    }

    if(!Number.isSafeInteger(observedDamage)||
       observedDamage<=0){
        throw new Error('Invalid observed damage');
    }

    if(!Number.isSafeInteger(tolerance)||
       tolerance<0){
        throw new Error('Invalid tolerance');
    }

    if(!Number.isFinite(reliability)||
       reliability<0||reliability>1){
        throw new Error('Invalid reliability');
    }

    if(typeof candidateCoverageConfirmed!=='boolean'){
        throw new Error('Invalid candidate coverage');
    }

    const ids=new Set();

    for(const build of builds){
        if(typeof build.candidateId!=='string'||
           !build.candidateId||
           ids.has(build.candidateId)){
            throw new Error('Invalid candidate identity');
        }

        ids.add(build.candidateId);

        if(!Number.isFinite(build.probability)||
           build.probability<0){
            throw new Error('Invalid candidate probability');
        }
    }

    const total=builds.reduce(
        (sum,b)=>sum+b.probability,0
    );

    if(!Number.isFinite(total)||total<=0){
        throw new Error('Invalid prior mass');
    }

    const prior=structuredClone(builds);
    const diagnostics=[];

    function deferred(reason){
        return {
            deferred:true,
            contradiction:false,
            reason,
            evidence:null,
            builds:prior,
            diagnostics
        };
    }

    if(!candidateCoverageConfirmed){
        return deferred('candidate-coverage-unconfirmed');
    }

    if(completeContext!==true){
        return deferred('incomplete-damage-context');
    }

    const updated=[];

    for(const build of prior){
        if(build.probability===0){
            updated.push({
                ...build,
                previousProbability:0,
                probability:0
            });

            continue;
        }

        const result=predictObservedDamage({
            attacker:build.config,
            defender:own,
            move:enemyMove,
            attackerEffects,
            defenderEffects,
            fieldContext,
            critical,
            completeContext
        });

        if(!result.ready){
            diagnostics.push({
                candidateId:build.candidateId,
                ready:false,
                reasons:result.reasons
            });

            return deferred('unresolved-candidate');
        }

        const matchRate=getDamageLikelihood(
            result.distribution,
            observedDamage,
            tolerance
        );

        // Preserve the existing soft-likelihood model.
        const likelihood=
            reliability*matchRate+
            (1-reliability)/16;

        const diagnostic={
            candidateId:build.candidateId,
            ready:true,
            predictedMin:result.distribution.min,
            predictedMax:result.distribution.max,
            matchRate,
            likelihood
        };

        diagnostics.push(diagnostic);

        updated.push({
            ...build,
            previousProbability:build.probability,
            probability:
                build.probability/total*likelihood,
            predictedMin:diagnostic.predictedMin,
            predictedMax:diagnostic.predictedMax,
            matchRate,
            likelihood
        });
    }

    const evidence=updated.reduce(
        (sum,b)=>sum+b.probability,0
    );

    const contradiction=!diagnostics.some(
        d=>d.ready&&d.matchRate>0
    );

    if(contradiction||evidence<=0){
        return {
            deferred:false,
            contradiction:true,
            reason:'no-matching-damage',
            evidence,
            builds:prior,
            diagnostics
        };
    }

    return {
        deferred:false,
        contradiction:false,
        reason:null,
        evidence,
        builds:updated.map(b=>({
            ...b,
            probability:b.probability/evidence
        })).sort(
            (a,b)=>b.probability-a.probability
        ),
        diagnostics
    };
}

module.exports={
    updateBuildsFromObservedDamage
};
