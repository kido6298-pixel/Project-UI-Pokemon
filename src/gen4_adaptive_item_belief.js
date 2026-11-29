'use strict';

const {EnemyBelief}=require('./enemy_belief');
const {estimateEnemyBuilds}=require('./enemy_builds');
const {getCandidateId}=require('./enemy_candidate_identity');
const {expandItemBuilds}=require('./gen4_item_build_expansion');

class AdaptiveItemBelief extends EnemyBelief {
    constructor({
        buildEstimator=estimateEnemyBuilds,
        maxCandidates=20000,
        maxStage=2
    }={}){
        super({buildEstimator});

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
        let budgetExceeded=false;
        let unresolved=false;
        let diagnosticContradictions=0;

        const start=record.observed.item!=null
            ? 0
            : record.itemExplorationStage??0;

        const end=record.observed.item!=null
            ? 0
            : this.maxStage;

        for(let stage=start;stage<=end;stage++){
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

        const formal=new EnemyBelief({
            buildEstimator:()=>structuredClone(builds)
        });

        const replay=structuredClone(record);

        replay.evidence=evidence.map(e=>{
            const copy=structuredClone(e);

            // Only the new observed-damage route is
            // supported by this experimental adapter.
            if(copy.type!=='damage' ||
               copy.options.mechanics!=='gen4-observed'){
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

            if(e.type!=='damage' ||
               e.options.mechanics!=='gen4-observed'){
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

        formal.rebuild(replay);

        record.builds=replay.builds;
        record.contradictions=replay.contradictions;
        record.contradictionDetails=replay.contradictionDetails;
        record.deferredDetails=replay.deferredDetails;

        record.itemExplorationStage=
            selected?.stage??start;

        record.itemExploration={
            stage:record.itemExplorationStage,
            attempts,
            budgetExceeded,
            historyUnsafe:unsafe,
            unresolved,
            diagnosticContradictions,
            itemCoverageConfirmed,
            candidateCount:record.builds.length,
            maxCandidates:this.maxCandidates,
            diagnosticOnly:!itemCoverageConfirmed ||
                unsafe || budgetExceeded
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
