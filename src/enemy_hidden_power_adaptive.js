'use strict';

const {EnemyBelief} = require('./enemy_belief');

const {
    detectHiddenPower,
    estimateHiddenPowerAwareBuilds
} = require('./enemy_hidden_power_estimator');

class AdaptiveHiddenPowerBelief {
    constructor({compressionEnabled=false}={}) {
        this.records = new Map();
        this.compressionEnabled=compressionEnabled;
    }

    rebuild(record,stage) {
        const belief = new EnemyBelief({
            buildEstimator: observed =>
                estimateHiddenPowerAwareBuilds(
                    observed,{stage}
                ),
            compressionEnabled:this.compressionEnabled
        });

        const source={
            observed:structuredClone(record.observed),
            evidence:record.evidence.map(e=>({
                type:e.type,
                eventId:e.eventId,
                options:structuredClone(e.options),
                context:{
                    hp:structuredClone(e.context.hp ?? null),
                    status:e.context.status || '',
                    boosts:structuredClone(
                        e.context.boosts || {}
                    ),
                    itemKnown:e.context.item != null,
                    item:e.context.item || '',
                    ability:e.context.ability || ''
                }
            })),
            evidenceKeys:new Set(
                record.evidence.map(
                    e=>e.type+':'+e.eventId
                )
            ),
            builds:[],
            contradictions:0
        };

        belief.rebuild(source);

        return structuredClone({
            observed:source.observed,
            builds:source.builds,
            evidenceCount:source.evidence.length,
            contradictions:source.contradictions,
            deferredCount:(source.deferredDetails || []).length,
            deferredDetails:source.deferredDetails || [],
            contradictionDetails:
                source.contradictionDetails || []
        });
    }

    resolve(record) {
        const hp=detectHiddenPower(
            record.observed.moves || []
        );

        const maxStage=hp.detected ? 2 : 0;

        let result;

        for(let stage=record.stage;stage<=maxStage;stage++){
            result=this.rebuild(record,stage);

            record.stage=stage;

            const expandable = result.contradictionDetails.some(
                e => e.type === 'damage' &&
                    /^Hidden Power(?: |$)/i.test(e.enemyMove || '')
            );

            if(!expandable){
                break;
            }
        }

        if(!result){
            throw new Error('Invalid exploration stage');
        }

        record.result=result;
        return record;
    }

    update(key,observed) {
        const previous=this.records.get(key);

        const record=previous
            ? structuredClone(previous)
            : {
                observed:{},
                evidence:[],
                stage:0
            };

        const incoming=structuredClone(observed);

        record.observed={
            ...record.observed,
            ...incoming,
            moves:[...new Set([
                ...(record.observed.moves || []),
                ...(incoming.moves || [])
            ])]
        };

        this.resolve(record);

        this.records.set(key,record);

        return this.get(key);
    }

    addEvidence(key,type,options,eventId) {
        const previous=this.records.get(key);

        if(!previous){
            throw new Error('Unknown enemy');
        }

        if(!eventId){
            throw new Error('Missing evidence ID');
        }

        if(!['order','damage','dealtDamage'].includes(type)){
            throw new Error('Unknown evidence type');
        }

        if(previous.evidence.some(
            e=>e.type===type&&e.eventId===eventId
        )){
            return false;
        }

        const record=structuredClone(previous);

        const resolvedOptions=structuredClone(options);

        if(type==='damage' &&
            /^Hidden Power(?: |$)/i.test(
                resolvedOptions.enemyMove || ''
            )){
            resolvedOptions.resolveHiddenPower=true;
        }

        record.evidence.push({
            type,
            options:resolvedOptions,
            eventId,
            context:structuredClone({
                hp:record.observed.hp ?? null,
                status:record.observed.status || '',
                boosts:record.observed.boosts || {},
                item:record.observed.item ?? null,
                ability:record.observed.ability || ''
            })
        });

        this.resolve(record);

        this.records.set(key,record);

        return true;
    }

    get(key) {
        const record=this.records.get(key);

        if(!record) return null;

        return structuredClone({
            ...record.result,
            explorationStage:record.stage
        });
    }

    reset() {
        this.records.clear();
    }
}

module.exports={AdaptiveHiddenPowerBelief};
