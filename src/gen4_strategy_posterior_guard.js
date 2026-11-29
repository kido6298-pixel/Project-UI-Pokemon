'use strict';

const {
    getAppliedEvidenceCount
}=require('./posterior_evidence_guard');

const EPSILON=1e-9;

function isObject(value){
    return value!==null &&
        typeof value==='object' &&
        !Array.isArray(value);
}

function distribution(builds){
    if(!Array.isArray(builds)||!builds.length){
        return null;
    }

    const probabilities=new Map();
    let total=0;

    for(const build of builds){
        if(!isObject(build) ||
           typeof build.candidateId!=='string' ||
           !build.candidateId.trim() ||
           probabilities.has(build.candidateId) ||
           !Number.isFinite(build.probability) ||
           build.probability<0 ||
           !isObject(build.config)){
            return null;
        }

        probabilities.set(
            build.candidateId,
            build.probability
        );

        total+=build.probability;
    }

    if(!Number.isFinite(total) ||
       Math.abs(total-1)>EPSILON){
        return null;
    }

    return probabilities;
}

function compareDistributions(prior,posterior){
    const a=distribution(prior);
    const b=distribution(posterior);

    if(!a||!b){
        return {
            comparable:false,
            reason:'invalid-probability-distribution',
            distance:null
        };
    }

    if(a.size!==b.size ||
       [...a.keys()].some(id=>!b.has(id))){
        return {
            comparable:false,
            reason:'candidate-set-mismatch',
            distance:null
        };
    }

    let distance=0;

    for(const id of [...a.keys()].sort()){
        distance+=Math.abs(a.get(id)-b.get(id));
    }

    return {
        comparable:true,
        reason:null,
        distance:Math.min(1,distance/2)
    };
}

function validReplayBudget(budget){
    if(!isObject(budget)){
        return false;
    }

    const {
        limit,used,remaining,deferredCount
    }=budget;

    return [
        limit,used,remaining,deferredCount
    ].every(n=>Number.isSafeInteger(n)&&n>=0) &&
        limit>=1 &&
        used<=limit &&
        remaining===limit-used;
}

function evaluateStrategyPosterior({
    belief,
    priorBuilds
}={}){
    const reasons=[];
    let appliedEvidenceCount=0;
    let distance=null;

    function reject(reason){
        if(!reasons.includes(reason)){
            reasons.push(reason);
        }
    }

    if(!isObject(belief)){
        reject('missing-belief');
    }else{
        appliedEvidenceCount=
            getAppliedEvidenceCount(belief);

        if(appliedEvidenceCount===0){
            reject('no-applied-evidence');
        }

        const counts=[
            belief.evidenceCount,
            belief.deferredCount,
            belief.contradictions
        ];

        const validCounts=counts.every(
            n=>Number.isSafeInteger(n)&&n>=0
        );

        if(!validCounts ||
           belief.deferredCount+
           belief.contradictions>
           belief.evidenceCount ||
           !Array.isArray(belief.deferredDetails) ||
           !Array.isArray(belief.contradictionDetails) ||
           belief.deferredDetails.length!==
               belief.deferredCount ||
           belief.contradictionDetails.length!==
               belief.contradictions){
            reject('invalid-evidence-accounting');
        }

        if(belief.contradictions>0){
            reject('unresolved-contradiction');
        }

        if(Array.isArray(belief.deferredDetails)){
            const unsafeReasons=new Set([
                'historical-candidate-baseline-missing',
                'historical-candidate-set-changed',
                'historical-state-transition-unresolved',
                'unresolved-historical-candidate',
                'item-candidate-limit',
                'damage-evaluation-limit',
                'historical-replay-budget-exhausted'
            ]);

            if(belief.deferredDetails.some(
                d=>!isObject(d) ||
                    typeof d.reason!=='string'
            )){
                reject('invalid-deferred-detail');
            }

            if(belief.deferredDetails.some(
                d=>unsafeReasons.has(d?.reason)
            )){
                reject('unresolved-historical-evidence');
            }
        }

        const budget=belief.historicalReplayBudget;

        if(!validReplayBudget(budget)){
            reject('invalid-replay-budget');
        }else if(budget.deferredCount>0){
            reject('historical-replay-budget-deferred');
        }

        if(belief.itemExploration!==undefined){
            const item=belief.itemExploration;

            if(!isObject(item)){
                reject('invalid-item-exploration');
            }else{
                if(item.diagnosticOnly!==false){
                    reject('diagnostic-only-candidates');
                }

                if(item.formalEvaluationBlocked!==false){
                    reject('formal-evaluation-blocked');
                }

                if(item.budgetExceeded!==false ||
                   item.baseBudgetExceeded!==false){
                    reject('candidate-budget-exceeded');
                }

                if(item.itemCoverageConfirmed!==true){
                    reject('item-coverage-unconfirmed');
                }

                if(item.historyUnsafe!==false){
                    reject('historical-state-unsafe');
                }

                if(item.unresolved!==false){
                    reject('item-exploration-unresolved');
                }

                if(!Number.isSafeInteger(
                    item.maxCandidates
                ) ||
                   item.maxCandidates<1 ||
                   !Array.isArray(belief.builds) ||
                   item.candidateCount!==
                       belief.builds.length ||
                   item.formalCandidateCount!==
                       belief.builds.length ||
                   item.fallbackCandidateCount!==0 ||
                   belief.builds.length>
                       item.maxCandidates){
                    reject('invalid-candidate-accounting');
                }
            }
        }

        const comparison=compareDistributions(
            priorBuilds,
            belief.builds
        );

        if(!comparison.comparable){
            reject(comparison.reason);
        }else{
            distance=comparison.distance;

            if(distance<=EPSILON){
                reject('no-probability-change');
            }
        }
    }

    return {
        eligible:reasons.length===0,
        reasons,
        appliedEvidenceCount,
        probabilityDistance:distance,
        numericalThreshold:EPSILON,
        execution_authorized:false,
        ready_for_execution:false
    };
}

module.exports={
    compareDistributions,
    evaluateStrategyPosterior
};
