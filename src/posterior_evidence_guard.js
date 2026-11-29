'use strict';

function getAppliedEvidenceCount(belief){
    if(!belief || typeof belief!=='object'){
        return 0;
    }

    const total=belief.evidenceCount;
    const deferred=belief.deferredCount ?? 0;
    const contradictions=belief.contradictions ?? 0;

    for(const count of [
        total,deferred,contradictions
    ]){
        if(!Number.isSafeInteger(count) || count<0){
            return 0;
        }
    }

    if(deferred+contradictions>total){
        return 0;
    }

    if(Array.isArray(belief.deferredDetails) &&
       belief.deferredDetails.length!==deferred){
        return 0;
    }

    if(Array.isArray(belief.contradictionDetails) &&
       belief.contradictionDetails.length!==contradictions){
        return 0;
    }

    return total-deferred-contradictions;
}

function hasAppliedEvidence(belief){
    return getAppliedEvidenceCount(belief)>0;
}

module.exports={
    getAppliedEvidenceCount,
    hasAppliedEvidence
};
