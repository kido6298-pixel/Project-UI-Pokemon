'use strict';

const {
    evaluateCandidateOrders
}=require('./gen4_candidate_order_context');

function updateBuildsFromObservedOrder({
    builds,
    ownFirst,
    reliability=0.95,
    candidateCoverageConfirmed=false,
    ...options
}={}){
    if(typeof ownFirst!=='boolean'){
        throw new Error('Invalid observed order');
    }

    if(!Number.isFinite(reliability) ||
       reliability<0.5 || reliability>1){
        throw new Error('Invalid reliability');
    }

    if(typeof candidateCoverageConfirmed!=='boolean'){
        throw new Error('Invalid candidate coverage flag');
    }

    const evaluation=evaluateCandidateOrders({
        ...options,
        builds
    });

    const prior=structuredClone(builds);

    if(!candidateCoverageConfirmed){
        return {
            contradiction:false,
            deferred:true,
            reason:'candidate-coverage-unconfirmed',
            unresolvedCount:evaluation.unresolvedCount,
            evidence:1,
            builds:prior,
            diagnostics:evaluation.results
        };
    }

    if(!evaluation.ready){
        return {
            contradiction:false,
            deferred:true,
            reason:'unresolved-action-order',
            unresolvedCount:evaluation.unresolvedCount,
            evidence:1,
            builds:prior,
            diagnostics:evaluation.results
        };
    }

    const predictions=new Map(
        evaluation.results.map(r=>[
            r.candidateId,r.prediction
        ])
    );

    const totalPrior=builds.reduce(
        (sum,b)=>sum+b.probability,0
    );

    let evidence=0;

    const weighted=prior.map(build=>{
        if(build.probability===0){
            return {
                build,
                likelihood:1,
                weight:0,
                predictedOwnFirst:null
            };
        }

        const prediction=predictions.get(
            build.candidateId
        );

        const chance=prediction.firstChance;

        if(!Number.isFinite(chance) ||
           chance<0 || chance>1){
            throw new Error('Invalid predicted probability');
        }

        const match=ownFirst ? chance : 1-chance;

        const likelihood=
            reliability*match+
            (1-reliability)*(1-match);

        const weight=
            build.probability/totalPrior*likelihood;

        evidence+=weight;

        return {
            build,
            likelihood,
            weight,
            predictedOwnFirst:chance
        };
    });

    const diagnostics=weighted.map(r=>({
        candidateId:r.build.candidateId,
        previousProbability:r.build.probability,
        predictedOwnFirst:r.predictedOwnFirst,
        likelihood:r.likelihood
    }));

    if(evidence===0){
        return {
            contradiction:true,
            deferred:false,
            reason:'zero-order-likelihood',
            unresolvedCount:0,
            evidence:0,
            builds:prior,
            diagnostics
        };
    }

    const posterior=weighted.map(r=>({
        ...r.build,
        probability:r.weight/evidence
    }));

    posterior.sort(
        (a,b)=>b.probability-a.probability
    );

    return {
        contradiction:false,
        deferred:false,
        unresolvedCount:0,
        evidence,
        builds:posterior,
        diagnostics
    };
}

module.exports={
    updateBuildsFromObservedOrder
};
