'use strict';

const {
    compressCandidates,
    restoreCandidates
}=require('./enemy_safe_compression');

const {
    updateBuildsFromDamage
}=require('./enemy_damage_inference');

const {
    updateBuildsFromDealtDamage
}=require('./enemy_defense_inference');

const {
    updateBuildsFromOrder
}=require('./enemy_order_inference');

const UPDATERS=Object.freeze({
    damage:updateBuildsFromDamage,
    dealtDamage:updateBuildsFromDealtDamage,
    order:updateBuildsFromOrder
});

function updateCompressedInference({
    type,
    builds,
    options={},
    enabled=true,
    minimumCandidates=128
}){
    if(!Object.hasOwn(UPDATERS,type)){
        throw new Error('Unsupported inference type');
    }

    if(!Array.isArray(builds)||!builds.length){
        throw new Error('No candidates');
    }

    if(!Number.isInteger(minimumCandidates)||
        minimumCandidates<1){
        throw new Error('Invalid compression threshold');
    }

    const updater=UPDATERS[type];

    function direct(reason){
        return {
            ...updater({...options,builds}),
            compression:{
                applied:false,
                reason,
                originalCount:builds.length,
                evaluatedCount:builds.length
            }
        };
    }

    if(!enabled){
        return direct('disabled');
    }

    if(type==='order'){
        return direct('order-direct');
    }

    if(builds.length<minimumCandidates){
        return direct('small-candidate-set');
    }

    const groups=compressCandidates(builds);

    if(groups.length===builds.length){
        return direct('no-equivalent-candidates');
    }

    const representatives=groups.map(g=>({
        ...g.representative,
        probability:g.probability
    }));

    const result=updater({
        ...options,
        builds:representatives
    });

    if(result.contradiction){
        return direct('contradiction-direct');
    }

    const buildsById=new Map(
        builds.map(b=>[b.candidateId,b])
    );

    const posterior=new Map(
        result.builds.map(b=>[
            b.candidateId,b
        ])
    );

    const diagnostics=new Map();

    const restored=restoreCandidates(
        groups.map(g=>{
            const evaluated=posterior.get(
                g.representative.candidateId
            );

            if(!evaluated ||
                !Number.isFinite(evaluated.probability)){
                throw new Error(
                    'Missing representative posterior'
                );
            }

            for(const member of g.members){
                diagnostics.set(
                    member.candidateId,
                    evaluated
                );
            }

            return {
                ...g,
                probability:evaluated.probability
            };
        })
    ).map(member=>{
        const evaluated=diagnostics.get(
            member.candidateId
        );

        const restoredMember={
            ...member,
            previousProbability:member.probability
        };

        const original=buildsById.get(
            member.candidateId
        );

        restoredMember.previousProbability=
            original.probability;

        for(const field of [
            'predictedMin',
            'predictedMax',
            'matches',
            'matchRate',
            'likelihood',
            'typeCompatible'
        ]){
            if(Object.hasOwn(evaluated,field)){
                restoredMember[field]=evaluated[field];
            }
        }

        return restoredMember;
    });

    return {
        ...result,
        builds:restored.sort(
            (a,b)=>b.probability-a.probability
        ),
        compression:{
            applied:true,
            reason:'equivalent-candidates',
            originalCount:builds.length,
            evaluatedCount:groups.length
        }
    };
}

module.exports={updateCompressedInference};
