const {
    estimateEnemyBuilds
} = require('./enemy_builds');

const {getCandidateId} = require('./enemy_candidate_identity');

const {
    updateBuildsFromOrder
} = require('./enemy_order_inference');

const {
    updateBuildsFromDamage
} = require('./enemy_damage_inference');

const {
    updateBuildsFromDealtDamage
} = require('./enemy_defense_inference');

const {getHPPercent}=require('./enemy_hp_percent');

function historicalCurrentHP(build,hp){
    const percent=getHPPercent(hp);

    if(!Number.isFinite(percent) ||
        percent<0 || percent>100){
        return build.config.curHP;
    }

    return Math.ceil(build.maxHP*percent/100);
}

function isHistoricalDamageEvidence(evidence){
    return evidence.options.mechanics==='gen4-historical' &&
        ['damage','dealtDamage'].includes(evidence.type);
}

function getHistoricalCandidateIds(builds){
    return builds.map(getCandidateId).sort();
}

function checkHistoricalReplayCandidates(evidence,builds){
    if(!isHistoricalDamageEvidence(evidence)){
        return null;
    }

    const original=evidence.historicalCandidateIds;

    if(!Array.isArray(original) ||
       original.length===0 ||
       original.some(id=>typeof id!=='string') ||
       new Set(original).size!==original.length){
        return {
            reason:'historical-candidate-baseline-missing',
            unresolvedCount:builds.length
        };
    }

    const current=getHistoricalCandidateIds(builds);
    const originalSet=new Set(original);
    const currentSet=new Set(current);

    const missing=original.filter(
        id=>!currentSet.has(id)
    );

    const added=current.filter(
        id=>!originalSet.has(id)
    );

    if(missing.length || added.length){
        return {
            reason:'historical-candidate-set-changed',
            unresolvedCount:missing.length+added.length
        };
    }

    return null;
}

class EnemyBelief {
    constructor({
        buildEstimator=estimateEnemyBuilds,
        compressionEnabled=false,
        maxHistoricalReplayEvaluations=20000
    }={}) {
        if (typeof buildEstimator !== 'function') {
            throw new TypeError('Invalid build estimator');
        }

        if(!Number.isSafeInteger(
            maxHistoricalReplayEvaluations
        ) || maxHistoricalReplayEvaluations<1){
            throw new RangeError(
                'Invalid historical replay budget'
            );
        }

        this.maxHistoricalReplayEvaluations=
            maxHistoricalReplayEvaluations;

        this.buildEstimator = buildEstimator;
        this.compressionEnabled = compressionEnabled;

        this.records = new Map();
    }

    update(key, observed) {
        const previous = this.records.get(key);
        let record = previous
            ? structuredClone(previous)
            : null;

        if (!record) {
            record = {
                observed: {},
                evidence: [],
                evidenceKeys: new Set(),
                builds: [],
                contradictions: 0
            };

        }

        record.observed = {
            ...record.observed,
            ...observed,
            moves: [...new Set([
                ...(record.observed.moves || []),
                ...(observed.moves || [])
            ])]
        };

        this.rebuild(record);
        this.records.set(key, record);

        return this.get(key);
    }

    evaluateEvidence(evidence, builds) {
        const options = evidence.options;

        if(options.mechanics === 'gen4-historical' &&
           ['damage','dealtDamage'].includes(evidence.type)){
            const {
                updateHistoricalDamage
            }=require('./gen4_historical_damage_inference');

            return updateHistoricalDamage({
                ...options,
                builds,
                direction:evidence.type==='damage'
                    ? 'received'
                    : 'dealt',
                move:evidence.type==='damage'
                    ? options.enemyMove
                    : options.ownMove
            });
        }

        if(evidence.type === 'damage' &&
           options.mechanics === 'gen4-observed'){
            const {
                updateBuildsFromObservedDamage
            }=require('./gen4_observed_damage_inference');

            return updateBuildsFromObservedDamage({
                ...options,
                builds
            });
        }

        const validatedHiddenPower =
            evidence.type === 'damage' &&
            options.resolveHiddenPower === true &&
            /^Hidden Power(?: |$)/i.test(
                options.enemyMove || ''
            ) &&
            builds.every(b =>
                ['Zapdos','Bronzong','Heatran'].includes(
                    b.config.species
                ) &&
                ['Pressure','Levitate','Flash Fire'].includes(
                    b.config.ability
                ) &&
                ['', 'Leftovers', 'Choice Scarf'].includes(
                    b.config.item || ''
                ) &&
                !b.config.status &&
                Object.values(
                    b.config.boosts || {}
                ).every(v => v === 0)
            ) &&
            options.own?.species === 'Snorlax' &&
            !Object.keys(options.field || {}).length &&
            !Object.keys(options.moveOptions || {}).length;

        if(this.compressionEnabled && validatedHiddenPower){
            const {updateCompressedInference} =
                require('./enemy_compressed_inference');

            return updateCompressedInference({
                type:evidence.type,
                builds,
                options
            });
        }

        if(evidence.type === 'order'){
            if(options.mechanics==='gen4-observed'){
                const {
                    updateBuildsFromObservedOrder
                }=require('./gen4_observed_order_inference');

                return updateBuildsFromObservedOrder({
                    ...options,
                    builds
                });
            }

            return updateBuildsFromOrder({
                ...options, builds
            });
        }

        if(evidence.type === 'dealtDamage'){
            return updateBuildsFromDealtDamage({
                ...options, builds
            });
        }

        return updateBuildsFromDamage({
            ...options, builds
        });
    }

    rebuild(record) {
        let builds = this.buildEstimator(
            structuredClone(record.observed)
        ).map(build => ({
            ...build,
            candidateId: getCandidateId(build)
        }));

        if (!builds.length) {
            throw new Error('No build candidates');
        }

        const ids = new Set();

        for (const build of builds) {
            if (ids.has(build.candidateId)) {
                throw new Error(
                    'Duplicate candidate ID: ' + build.candidateId
                );
            }

            ids.add(build.candidateId);

            if (!Number.isFinite(build.probability) ||
                build.probability < 0) {
                throw new Error('Invalid candidate probability');
            }
        }

        const total = builds.reduce(
            (sum, build) => sum + build.probability, 0
        );

        if (Math.abs(total - 1) > 1e-9) {
            throw new Error('Invalid candidate probability sum');
        }

        record.priorBuilds=structuredClone(builds);
        let historicalEvaluationsUsed=0;
        let historicalBudgetDeferredCount=0;

        let contradictions = 0;
        const contradictionDetails = [];
        const deferredDetails = [];
        const appliedOrderSignatures = new Set();
        const {getOrderEvidenceSignature} =
            require('./gen4_order_evidence_identity');

        for (const evidence of record.evidence) {
            const replayGuard=checkHistoricalReplayCandidates(
                evidence,builds
            );

            if(replayGuard){
                deferredDetails.push({
                    type:evidence.type,
                    eventId:evidence.eventId,
                    reason:replayGuard.reason,
                    unresolvedCount:replayGuard.unresolvedCount
                });

                continue;
            }

            const historical =
                evidence.options.mechanics === 'gen4-historical' &&
                ['damage', 'dealtDamage'].includes(evidence.type)
                ? structuredClone(builds)
                : builds.map(build => ({
                ...build,
                config: {
                    ...build.config,
                    curHP: historicalCurrentHP(
                        build,evidence.context.hp
                    ),
                    status: evidence.context.status,
                    boosts: evidence.context.boosts,
                    item: evidence.context.itemKnown
                        ? evidence.context.item
                        : build.config.item,
                    ability: evidence.context.ability ||
                        build.config.ability
                }
            }));

            const orderSignature =
                evidence.type === 'order' &&
                evidence.options.mechanics === 'gen4-observed'
                    ? getOrderEvidenceSignature(
                        evidence.options, historical
                    )
                    : null;

            if (orderSignature &&
                appliedOrderSignatures.has(orderSignature)) {
                deferredDetails.push({
                    type: evidence.type,
                    eventId: evidence.eventId,
                    reason: 'repeated-order-condition',
                    unresolvedCount: 0
                });
                continue;
            }

            const historicalDamage=
                isHistoricalDamageEvidence(evidence);

            let evaluationEvidence=evidence;

            if(historicalDamage){

                const requested=
                    evidence.options.maxEvaluations===undefined
                        ? 20000
                        : evidence.options.maxEvaluations;

                if(!Number.isSafeInteger(requested)||
                   requested<1){
                    throw new RangeError(
                        'Invalid evaluation budget'
                    );
                }

                const remaining=
                    this.maxHistoricalReplayEvaluations-
                    historicalEvaluationsUsed;

                if(remaining<=0){

                    historicalBudgetDeferredCount++;

                    deferredDetails.push({
                        type:evidence.type,
                        eventId:evidence.eventId,
                        reason:'historical-replay-budget-exhausted',
                        unresolvedCount:historical.length
                    });

                    continue;
                }

                evaluationEvidence={
                    ...evidence,
                    options:{
                        ...evidence.options,
                        maxEvaluations:Math.min(
                            requested,remaining
                        )
                    }
                };
            }

            const result = this.evaluateEvidence(
                evaluationEvidence, historical
            );

            if(historicalDamage){

                const used=result.evaluations??0;

                if(!Number.isSafeInteger(used)||
                   used<0||
                   used>evaluationEvidence.options.maxEvaluations){
                    throw new Error(
                        'Invalid historical evaluation count'
                    );
                }

                historicalEvaluationsUsed+=used;

                if(result.reason==='damage-evaluation-limit'){
                    historicalBudgetDeferredCount++;
                }
            }

            if (result.deferred) {
                deferredDetails.push({
                    type:evidence.type,
                    eventId:evidence.eventId,
                    reason:result.reason,
                    unresolvedCount:result.unresolvedCount
                });
                continue;
            }

            if (result.contradiction) {
                contradictions++;

                contradictionDetails.push({
                    type: evidence.type,
                    eventId: evidence.eventId,
                    enemyMove: evidence.options.enemyMove || null,
                    ownMove: evidence.options.ownMove || null
                });

                continue;
            }

            if (orderSignature) {
                appliedOrderSignatures.add(orderSignature);
            }

            const probabilities = new Map(
                result.builds.map(b => [
                    getCandidateId(b),
                    b.probability
                ])
            );

            builds = builds.map(build => {
                const probability = probabilities.get(
                    build.candidateId
                );

                if (probability === undefined) {
                    throw new Error(
                        'Candidate identity mismatch: ' +
                        build.candidateId
                    );
                }

                return {...build, probability};
            });
        }

        record.builds = builds.sort(
            (a, b) => b.probability - a.probability
        );

        record.contradictions = contradictions;
        record.contradictionDetails = contradictionDetails;
        record.deferredDetails = deferredDetails;

        record.historicalReplayBudget={
            limit:this.maxHistoricalReplayEvaluations,
            used:historicalEvaluationsUsed,
            remaining:
                this.maxHistoricalReplayEvaluations-
                historicalEvaluationsUsed,
            deferredCount:historicalBudgetDeferredCount
        };
    }

    addEvidence(key, type, options, eventId) {
        const previous = this.records.get(key);
        const record = previous
            ? structuredClone(previous)
            : null;

        if (!record) {
            throw new Error('Unknown enemy: ' + key);
        }

        if (!eventId) {
            throw new Error('Missing evidence ID');
        }

        if (!['order', 'damage', 'dealtDamage'].includes(type)) {
            throw new Error('Unknown evidence type: ' + type);
        }

        const context = {
            hp: structuredClone(record.observed.hp ?? null),
            status: record.observed.status || '',
            boosts: {
                ...(record.observed.boosts || {})
            },
            itemKnown: record.observed.item != null,
            item: record.observed.item || '',
            ability: record.observed.ability || ''
        };

        const signature = type + ':' + eventId;

        if (record.evidenceKeys.has(signature)) {
            return false;
        }

        record.evidenceKeys.add(signature);

        record.evidence.push({
            type,
            eventId,
            options: structuredClone(options),
            ...(isHistoricalDamageEvidence({type,options})
                ? {
                    historicalCandidateIds:
                        getHistoricalCandidateIds(record.builds)
                }
                : {}),
            context
        });

        this.rebuild(record);
        this.records.set(key, record);

        return true;
    }

    get(key) {
        const record = this.records.get(key);

        if (!record) return null;

        return structuredClone({
            observed: record.observed,
            priorBuilds: record.priorBuilds || null,
            builds: record.builds,
            evidenceCount: record.evidence.length,
            contradictionDetails: record.contradictionDetails || [],
            deferredCount:(record.deferredDetails || []).length,
            deferredDetails:record.deferredDetails || [],
            historicalReplayBudget:
                record.historicalReplayBudget || null,
            contradictions: record.contradictions
        });
    }

    reset() {
        this.records.clear();
    }
}

module.exports = { EnemyBelief };

