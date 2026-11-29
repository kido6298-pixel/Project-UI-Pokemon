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

class EnemyBelief {
    constructor({
        buildEstimator=estimateEnemyBuilds,
        compressionEnabled=false
    }={}) {
        if (typeof buildEstimator !== 'function') {
            throw new TypeError('Invalid build estimator');
        }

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

        let contradictions = 0;
        const contradictionDetails = [];

        for (const evidence of record.evidence) {
            const historical = builds.map(build => ({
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

            const result = this.evaluateEvidence(
                evidence, historical
            );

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
            builds: record.builds,
            evidenceCount: record.evidence.length,
            contradictionDetails: record.contradictionDetails || [],
            contradictions: record.contradictions
        });
    }

    reset() {
        this.records.clear();
    }
}

module.exports = { EnemyBelief };

