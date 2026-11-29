'use strict';

const {
    generateEnemyItemCandidates
}=require('./gen4_enemy_item_candidates');

function expandItemBuilds({
    builds,
    observed,
    stage=0,
    maxCandidates=20000
}={}){
    if(!Array.isArray(builds)||!builds.length){
        throw new TypeError('Missing base builds');
    }

    if(!observed||typeof observed!=='object'){
        throw new TypeError('Missing observation');
    }

    if(![0,1,2].includes(stage)){
        throw new RangeError('Invalid item stage');
    }

    if(!Number.isSafeInteger(maxCandidates)||
       maxCandidates<1){
        throw new RangeError('Invalid candidate limit');
    }

    const ids=new Set();
    let total=0;

    for(const build of builds){
        if(!build.config||
           typeof build.candidateId!=='string'||
           !build.candidateId||
           ids.has(build.candidateId)){
            throw new Error('Invalid base candidate');
        }

        if(!Number.isFinite(build.probability)||
           build.probability<0){
            throw new Error('Invalid base probability');
        }

        ids.add(build.candidateId);
        total+=build.probability;
    }

    if(!Number.isFinite(total)||total<=0){
        throw new Error('Invalid total probability');
    }

    const plans=[];
    let requiredCount=0;

    for(const build of builds){
        if(build.probability===0) continue;

        const items=generateEnemyItemCandidates({
            observed,
            config:build.config,
            stage
        });

        requiredCount+=items.candidates.length;

        plans.push({build,items});
    }

    if(requiredCount>maxCandidates){
        return {
            ready:false,
            reason:'item-candidate-limit',
            stage,
            requiredCount,
            maxCandidates,
            itemCoverageConfirmed:false,
            builds:structuredClone(builds)
        };
    }

    const expanded=[];

    for(const {build,items} of plans){
        for(const candidate of items.candidates){
            const result=structuredClone(build);

            result.baseCandidateId=build.candidateId;

            result.candidateId=JSON.stringify([
                'gen4-item-v1',
                build.candidateId,
                candidate.item
            ]);

            result.config.item=candidate.item;

            result.probability=
                build.probability/total*
                candidate.probability;

            result.itemPrior=candidate.probability;

            expanded.push(result);
        }
    }

    expanded.sort(
        (a,b)=>b.probability-a.probability||
        a.candidateId.localeCompare(b.candidateId)
    );

    return {
        ready:true,
        reason:null,
        stage,
        requiredCount,
        maxCandidates,
        itemCoverageConfirmed:
            plans.every(p=>p.items.coverageConfirmed),
        builds:expanded
    };
}

module.exports={expandItemBuilds};
