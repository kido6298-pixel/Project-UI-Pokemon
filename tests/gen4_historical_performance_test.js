'use strict';

const assert = require('node:assert/strict');
const {performance} = require('node:perf_hooks');

const {
    EnemyBelief
} = require('../src/enemy_belief');

const {
    AdaptiveItemBelief
} = require('../src/gen4_adaptive_item_belief');

const {
    LiveEnemyInference
} = require('../src/live_enemy_inference');

const {
    updateHistoricalDamage
} = require('../src/gen4_historical_damage_inference');

const {
    createHistoricalSnapshot
} = require('../src/gen4_historical_damage_context');

const {
    predictObservedDamage
} = require('../src/gen4_observed_damage');

const {
    estimateEnemyBuilds
} = require('../src/enemy_builds');

const {
    getCandidateId
} = require('../src/enemy_candidate_identity');

const {
    expandItemBuilds
} = require('../src/gen4_item_build_expansion');

const {
    Pokemon,
    Generations
} = require('@smogon/calc');

const gen = Generations.get(4);

const results = [];

function benchmark(name, iterations, fn) {

    const reference = fn();

    for (let i = 0; i < 3; i++) {
        assert.deepEqual(fn(), reference);
    }

    const times = [];

    for (let i = 0; i < iterations; i++) {

        const start = performance.now();
        const result = fn();
        const elapsed = performance.now() - start;

        assert.deepEqual(result, reference);

        times.push(elapsed);
    }

    times.sort((a,b) => a-b);

    const mean = times.reduce(
        (sum,n) => sum+n,0
    ) / times.length;

    const row = {
        scenario:name,
        iterations,
        minMs:Number(times[0].toFixed(3)),
        meanMs:Number(mean.toFixed(3)),
        p50Ms:Number(
            times[Math.ceil(times.length*0.5)-1]
                .toFixed(3)
        ),
        p95Ms:Number(
            times[Math.ceil(times.length*0.95)-1]
                .toFixed(3)
        ),
        maxMs:Number(times.at(-1).toFixed(3))
    };

    results.push(row);

    console.log(JSON.stringify({
        ...row,
        result:reference
    }));

    return reference;
}

function normalized(builds) {

    const total = builds.reduce(
        (sum,b) => sum+b.probability,0
    );

    assert.ok(
        Math.abs(total-1) < 1e-9
    );

    assert.equal(
        new Set(
            builds.map(b=>b.candidateId)
        ).size,
        builds.length
    );
}

function distribution(builds) {

    normalized(builds);

    return builds.map(b=>[
        b.candidateId,
        b.probability
    ]).sort((a,b)=>
        a[0].localeCompare(b[0])
    );
}

const own = {
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    item:''
};

const config = {
    species:'Infernape',
    level:50,
    nature:'Hardy',
    ability:'Blaze',
    item:'',
    status:'',
    boosts:{},
    evs:{spa:252}
};

const maxHP = new Pokemon(
    gen,config.species,config
).maxHP();

const builds = [
    {
        candidateId:'normal',
        probability:0.5,
        maxHP,
        config:{...config}
    },
    {
        candidateId:'orb',
        probability:0.5,
        maxHP,
        config:{
            ...config,
            item:'Life Orb'
        }
    }
];

const effects = {
    embargo:false,
    gastroacid:false
};

const fieldContext = {
    weather:'',
    reflect:false,
    lightScreen:false,
    gravity:false,
    trickRoom:false
};

const snapshot = createHistoricalSnapshot({
    hp:100,
    item:null,
    ability:'Blaze',
    status:'',
    boosts:{}
});

const prediction = predictObservedDamage({
    attacker:{
        ...config,
        curHP:maxHP
    },
    defender:own,
    move:'Flamethrower',
    attackerEffects:effects,
    defenderEffects:effects,
    fieldContext,
    critical:false,
    completeContext:true
});

assert.equal(prediction.ready,true);

const input = {
    builds,
    own,
    snapshot,
    direction:'received',
    move:'Flamethrower',
    observedDamage:prediction.prediction.rolls[0],
    itemContinuityConfirmed:true,
    attackerEffects:effects,
    defenderEffects:effects,
    fieldContext,
    critical:false,
    completeContext:true,
    candidateCoverageConfirmed:true
};

console.log('\n=== REAL DAMAGE CALCULATION ===');

benchmark('historical-real-damage',30,()=>{

    const result = updateHistoricalDamage(input);

    assert.equal(result.deferred,false);
    assert.equal(result.contradiction,false);
    assert.equal(result.evaluations,2);

    return {
        evaluations:result.evaluations,
        probabilities:distribution(result.builds)
    };
});

console.log('\n=== REPLAY BUDGET ===');

benchmark('historical-budget-block',30,()=>{

    const result = updateHistoricalDamage({
        ...input,
        maxEvaluations:1
    });

    assert.equal(result.deferred,true);
    assert.equal(result.evaluations,0);

    assert.deepEqual(
        result.builds,
        builds
    );

    return {
        reason:result.reason,
        evaluations:result.evaluations
    };
});

const observation = {
    species:'Infernape',
    level:50,
    hp:{percent:100},
    item:null,
    ability:'Blaze',
    status:'',
    boosts:{},
    moves:['Flamethrower']
};

console.log('\n=== REAL HISTORICAL REPLAY ===');

for (const count of [1,5,10]) {

    benchmark(
        'enemy-belief-replay-'+count,
        10,
        ()=>{

            const belief = new EnemyBelief({
                buildEstimator:()=>
                    structuredClone(builds)
            });

            belief.update(
                'enemy',
                observation
            );

            for(let i=0;i<count;i++){

                assert.equal(
                    belief.addEvidence(
                        'enemy',
                        'damage',
                        {
                            ...input,
                            mechanics:'gen4-historical',
                            enemyMove:'Flamethrower'
                        },
                        'damage-'+i
                    ),
                    true
                );
            }

            const r = belief.get('enemy');

            assert.equal(r.evidenceCount,count);
            assert.equal(r.deferredCount,0);
            assert.equal(r.contradictions,0);

            assert.equal(
                r.historicalReplayBudget.used,
                count*2
            );

            return {
                evidenceCount:r.evidenceCount,
                evaluations:r.historicalReplayBudget.used,
                probabilities:distribution(r.builds)
            };
        }
    );
}

console.log('\n=== REAL CANDIDATE EXPANSION ===');

for(const species of [
    'Infernape',
    'Bronzong',
    'Garchomp'
]){

    const observed = {
        species,
        level:50,
        hp:{percent:100},
        item:null,
        ability:null,
        status:'',
        boosts:{},
        moves:[]
    };

    const base = estimateEnemyBuilds(
        observed
    ).map(b=>({
        ...b,
        candidateId:getCandidateId(b)
    }));

    normalized(base);

    for(const stage of [0,1,2]){

        benchmark(
            species+'-stage-'+stage,
            10,
            ()=>{

                const r = expandItemBuilds({
                    builds:base,
                    observed,
                    stage,
                    maxCandidates:20000
                });

                assert.equal(r.ready,true);

                assert.equal(
                    r.itemCoverageConfirmed,
                    false
                );

                normalized(r.builds);

                return {
                    baseCandidates:base.length,
                    expandedCandidates:r.builds.length,
                    coverageConfirmed:
                        r.itemCoverageConfirmed
                };
            }
        );
    }
}

console.log('\n=== ADAPTIVE BELIEF ===');

for(const item of [null,'Leftovers']){

    benchmark(
        item===null
            ? 'adaptive-unknown-item'
            : 'adaptive-known-item',
        10,
        ()=>{

            const belief = new AdaptiveItemBelief({
                maxStage:0,
                maxCandidates:20000
            });

            belief.update('enemy',{
                ...observation,
                item
            });

            const r = belief.get('enemy');

            normalized(r.builds);

            return {
                candidates:r.builds.length,
                stage:r.itemExploration.stage,
                coverageConfirmed:
                    r.itemExploration.itemCoverageConfirmed,
                evaluations:
                    r.historicalReplayBudget.used
            };
        }
    );
}

console.log('\n=== LIVE DIAGNOSTIC PROCESSING ===');

for(const count of [1,5,10]){

    benchmark(
        'live-deferred-evidence-'+count,
        10,
        ()=>{

            const live = new LiveEnemyInference(
                'p1',
                {historicalTracking:true}
            );

            const key = 'p2a: Infernape';

            const observed = {
                ...observation,
                item:'Life Orb'
            };

            for(let i=0;i<count;i++){

                live.process({
                    type:'damage',
                    id:'damage-'+i,
                    move:'Flamethrower',
                    damage:50,
                    context:{
                        enemyIdent:key,
                        ownIdent:'p1a: Snorlax',
                        own:{
                            species:'Snorlax',
                            level:50
                        },
                        enemy:structuredClone(observed),
                        weather:'',
                        field:{},
                        sideConditions:{
                            p1:{},
                            p2:{}
                        },
                        historical:{
                            sequence:i+1,
                            snapshot:
                                createHistoricalSnapshot(
                                    observed
                                ),
                            itemContinuityConfirmed:false,
                            abilityContinuityConfirmed:false
                        }
                    }
                });
            }

            const r = live.belief.get(key);

            assert.equal(r.evidenceCount,count);
            assert.equal(r.deferredCount,count);
            assert.equal(r.contradictions,0);
            assert.equal(r.historicalReplayBudget.used,0);

            assert.equal(
                live.stats.damageAccepted,
                0
            );

            normalized(r.builds);

            return {
                evidenceCount:r.evidenceCount,
                deferredCount:r.deferredCount,
                candidates:r.builds.length,
                evaluations:r.historicalReplayBudget.used
            };
        }
    );
}

assert.equal(results.length,19);

console.log('\n=== PERFORMANCE SUMMARY ===');

console.table(results);

console.log(
    'Benchmark scenarios:',
    results.length
);

console.log('Deterministic replay: PASS');
console.log('Probability normalization: PASS');
console.log('Replay budget protection: PASS');
console.log('Live historical calculations: ZERO');
console.log('HISTORICAL PERFORMANCE: PASS');
