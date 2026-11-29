'use strict';

const {EnemyBelief}=require('./enemy_belief');
const {estimateEnemyBuilds}=require('./enemy_builds');
const {getCandidateId}=require('./enemy_candidate_identity');
const {expandItemBuilds}=require('./gen4_item_build_expansion');

function isHistoricalDamage(evidence){
    return ['damage','dealtDamage'].includes(
        evidence.type
    ) &&
    evidence.options.mechanics==='gen4-historical';
}

function isObservedDamage(evidence){
    return evidence.type==='damage' &&
        evidence.options.mechanics==='gen4-observed';
}

function isSupportedFormalEvidence(evidence){
    return isObservedDamage(evidence) ||
        isHistoricalDamage(evidence);
}

function describeCandidateTransition(
    previousBuilds,
    nextBuilds
){
    const previousIds=new Set(
        previousBuilds.map(b=>b.candidateId)
    );

    const nextIds=new Set(
        nextBuilds.map(b=>b.candidateId)
    );

    const retained=nextBuilds.filter(
        b=>previousIds.has(b.candidateId)
    );

    const added=nextBuilds.filter(
        b=>!previousIds.has(b.candidateId)
    );

    const removed=previousBuilds.filter(
        b=>!nextIds.has(b.candidateId)
    );

    const retainedPriorMass=retained.reduce(
        (sum,b)=>sum+b.probability,0
    );

    const addedPriorMass=added.reduce(
        (sum,b)=>sum+b.probability,0
    );

    return {
        initialized:previousIds.size>0,
        previousCount:previousIds.size,
        nextCount:nextIds.size,
        retainedCount:retained.length,
        addedCount:added.length,
        removedCount:removed.length,
        changed:previousIds.size>0 &&
            (added.length>0 || removed.length>0),
        retainedPriorMass,
        addedPriorMass,
        priorRebuilt:true,
        posteriorTransferred:false,
        coveragePromoted:false
    };
}

class AdaptiveItemBelief extends EnemyBelief {
    constructor({
        buildEstimator=estimateEnemyBuilds,
        maxCandidates=20000,
        maxStage=2,
        maxHistoricalReplayEvaluations=20000
    }={}){
        super({
            buildEstimator,
            maxHistoricalReplayEvaluations
        });

        if(!Number.isSafeInteger(maxCandidates) ||
           maxCandidates<1){
            throw new RangeError('Invalid candidate budget');
        }

        if(![0,1,2].includes(maxStage)){
            throw new RangeError('Invalid maximum stage');
        }

        this.maxCandidates=maxCandidates;
        this.maxStage=maxStage;
    }

    rebuild(record){
        const previousBuilds=structuredClone(
            record.builds||[]
        );

        const previousStage=
            record.itemExplorationStage??null;

        const base=this.buildEstimator(
            structuredClone(record.observed)
        ).map(b=>({
            ...b,
            candidateId:getCandidateId(b)
        }));

        const evidence=record.evidence;

        const eligible=evidence.filter(e=>
            e.type==='damage' &&
            e.options.mechanics==='gen4-observed' &&
            e.options.completeContext===true
        );

        // Historical item transitions are not yet modeled.
        // Never reinterpret an unknown historical item as
        // a subsequently confirmed current item.
        const historyUnsafe=evidence.some(e=>{
            const currentKnown=record.observed.item!=null;

            return currentKnown &&
                (!e.context.itemKnown ||
                 e.context.item!==record.observed.item);
        });

        const abilityHistoryUnsafe=evidence.some(e=>
            !!record.observed.ability &&
            e.context.ability!==record.observed.ability
        );

        const unsafe=historyUnsafe||abilityHistoryUnsafe;

        const attempts=[];
        let selected=null;
        const baseBudgetExceeded=
            base.length>this.maxCandidates;

        let budgetExceeded=baseBudgetExceeded;
        let unresolved=false;
        let diagnosticContradictions=0;

        const start=record.observed.item!=null
            ? 0
            : record.itemExplorationStage??0;

        const end=record.observed.item!=null
            ? 0
            : this.maxStage;

        for(let stage=start;
            !baseBudgetExceeded&&stage<=end;
            stage++){
            const expansion=expandItemBuilds({
                builds:base,
                observed:record.observed,
                stage,
                maxCandidates:this.maxCandidates
            });

            const attempt={
                stage,
                requiredCount:expansion.requiredCount,
                ready:expansion.ready,
                contradictions:null,
                deferredCount:null
            };

            attempts.push(attempt);

            if(!expansion.ready){
                budgetExceeded=true;
                break;
            }

            selected=expansion;

            if(!eligible.length||unsafe){
                break;
            }

            // Diagnostic replay only.
            // This temporary belief is never returned as
            // the authoritative posterior.
            const diagnostic=new EnemyBelief({
                buildEstimator:()=>structuredClone(
                    expansion.builds
                )
            });

            const probe=structuredClone(record);

            probe.evidence=eligible.map(e=>({
                ...structuredClone(e),
                options:{
                    ...structuredClone(e.options),
                    candidateCoverageConfirmed:true
                }
            }));

            diagnostic.rebuild(probe);

            diagnosticContradictions=probe.contradictions;
            unresolved=probe.deferredDetails.length>0;

            attempt.contradictions=probe.contradictions;
            attempt.deferredCount=probe.deferredDetails.length;

            if(unresolved||
               diagnosticContradictions===0){
                break;
            }
        }

        // Formal replay must not inherit the diagnostic
        // coverage override.
        const builds=selected
            ? selected.builds
            : base;

        const itemCoverageConfirmed=
            selected?.itemCoverageConfirmed===true;

        const candidateTransition=
            describeCandidateTransition(
                previousBuilds,
                builds
            );

        const formal=new EnemyBelief({
            buildEstimator:()=>structuredClone(builds),
            maxHistoricalReplayEvaluations:
                this.maxHistoricalReplayEvaluations
        });

        const replay=structuredClone(record);

        replay.evidence=evidence.map(e=>{
            const copy=structuredClone(e);

            // Historical evidence is supported only
            // in formal replay. Diagnostic expansion must
            // not override historical candidate coverage.
            if(!isSupportedFormalEvidence(copy)){
                return copy;
            }

            copy.options.candidateCoverageConfirmed=
                copy.options.candidateCoverageConfirmed===true &&
                itemCoverageConfirmed &&
                !unsafe &&
                !budgetExceeded;

            return copy;
        });

        const originalEvaluate=formal.evaluateEvidence.bind(formal);

        formal.evaluateEvidence=(e,builds)=>{
            let reason=null;

            if(!isSupportedFormalEvidence(e)){
                reason='unsupported-adaptive-evidence';
            }else if(unsafe){
                reason='historical-state-transition-unresolved';
            }else if(budgetExceeded){
                reason='item-candidate-limit';
            }

            if(reason){
                return {
                    deferred:true,
                    contradiction:false,
                    reason,
                    unresolvedCount:builds.length,
                    builds
                };
            }

            return originalEvaluate(e,builds);
        };

        const formalEvaluationBlocked=
            budgetExceeded ||
            builds.length>this.maxCandidates;

        if(formalEvaluationBlocked){
            // Preserve the unresolved diagnostic candidates.
            // Do not run formal inference over an incomplete
            // or oversized candidate universe.
            replay.builds=structuredClone(builds);
            replay.contradictions=0;

            replay.historicalReplayBudget={
                limit:this.maxHistoricalReplayEvaluations,
                used:0,
                remaining:this.maxHistoricalReplayEvaluations,
                deferredCount:0
            };
            replay.contradictionDetails=[];

            replay.deferredDetails=evidence.map(e=>({
                type:e.type,
                eventId:e.eventId,
                reason:'item-candidate-limit',
                unresolvedCount:builds.length
            }));
        }else{
            formal.rebuild(replay);
        }

        record.historicalReplayBudget=
            structuredClone(
                replay.historicalReplayBudget
            );

        record.priorBuilds=
            formalEvaluationBlocked
                ? null
                : structuredClone(replay.priorBuilds);
        record.builds=replay.builds;
        record.contradictions=replay.contradictions;
        record.contradictionDetails=replay.contradictionDetails;
        record.deferredDetails=replay.deferredDetails;

        record.itemExplorationStage=
            selected?.stage??start;

        record.itemExploration={
            stage:record.itemExplorationStage,
            attempts,
            candidateTransition:{
                ...candidateTransition,
                previousStage,
                nextStage:record.itemExplorationStage
            },
            budgetExceeded,
            baseBudgetExceeded,
            formalEvaluationBlocked,
            formalCandidateCount:
                formalEvaluationBlocked
                    ? 0
                    : builds.length,
            fallbackCandidateCount:
                formalEvaluationBlocked
                    ? builds.length
                    : 0,
            historyUnsafe:unsafe,
            unresolved,
            diagnosticContradictions,
            historicalEvidenceCount:
                evidence.filter(isHistoricalDamage).length,
            historicalDiagnosticEnabled:false,
            itemCoverageConfirmed,
            candidateCount:record.builds.length,
            maxCandidates:this.maxCandidates,
            diagnosticOnly:!itemCoverageConfirmed ||
                unsafe || formalEvaluationBlocked
        };
    }

    get(key){
        const result=super.get(key);

        if(!result) return null;

        return {
            ...result,
            itemExploration:structuredClone(
                this.records.get(key).itemExploration
            )
        };
    }
}

module.exports={AdaptiveItemBelief};
