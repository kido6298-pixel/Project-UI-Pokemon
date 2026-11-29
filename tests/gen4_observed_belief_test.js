'use strict';

const assert=require('node:assert/strict');

const {
    EnemyBelief
}=require('../src/enemy_belief');

const {
    AdaptiveHiddenPowerBelief
}=require('../src/enemy_hidden_power_adaptive');

const {
    updateBuildsFromObservedOrder
}=require('../src/gen4_observed_order_inference');

const own={
    species:'Garchomp',
    level:50,
    nature:'Jolly',
    evs:{atk:252,spe:252},
    ability:'Sand Veil',
    item:''
};

const initial={
    species:'Zapdos',
    ability:'Pressure',
    hp:100,
    status:'',
    boosts:{},
    moves:['Thunderbolt']
};

function estimator(observed){
    return [
        ['normal',''],
        ['scarf','Choice Scarf']
    ].map(([id,item])=>({
        candidateId:id,
        name:id,
        probability:0.5,
        maxHP:165,
        config:{
            species:'Zapdos',
            level:50,
            nature:'Timid',
            evs:{spa:252,spe:252},
            ability:observed.ability,
            item:observed.item ?? item,
            status:observed.status || '',
            boosts:structuredClone(
                observed.boosts || {}
            ),
            curHP:Math.ceil(
                165*(observed.hp ?? 100)/100
            )
        }
    }));
}

function options(overrides={}){
    return {
        mechanics:'gen4-observed',
        own:structuredClone(own),
        ownObserved:{
            ability:'Sand Veil',
            item:'',
            volatileEffects:{}
        },
        enemyObserved:{
            ability:'Pressure',
            item:null,
            volatileEffects:{}
        },
        turn:1,
        weather:'',
        ownTailwind:false,
        enemyTailwind:false,
        trickRoom:false,
        ownPriority:0,
        enemyPriority:0,
        completeEffectHistory:true,
        candidateCoverageConfirmed:true,
        ownFirst:true,
        reliability:0.98,
        ...overrides
    };
}

function create(observed={}){
    const belief=new EnemyBelief({
        buildEstimator:estimator
    });

    belief.update('enemy',{
        ...initial,
        ...observed
    });

    return belief;
}

function posterior(result){
    return Object.fromEntries(
        result.builds.map(b=>[
            b.candidateId,b.probability
        ])
    );
}

function equalPosterior(a,b){
    const x=posterior(a);
    const y=posterior(b);

    assert.deepEqual(
        Object.keys(x).sort(),
        Object.keys(y).sort()
    );

    for(const id of Object.keys(x)){
        assert.ok(
            Math.abs(x[id]-y[id])<1e-12,
            id+': '+x[id]+' != '+y[id]
        );
    }
}

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

for(const [name,extra] of [
    ['Normal order',{}],
    ['Enemy first',{ownFirst:false}],
    ['Trick Room',{trickRoom:true}],
    ['Tailwind',{enemyTailwind:true}],
    ['Priority',{ownPriority:1}],
    ['Embargo',{
        enemyObserved:{
            ability:'Pressure',
            item:null,
            volatileEffects:{
                embargo:{active:true}
            }
        }
    }]
]){
    check(name+' belief integration',()=>{
        const belief=create();
        const input=options(extra);

        const expected=updateBuildsFromObservedOrder({
            ...input,
            builds:belief.get('enemy').builds
        });

        assert.equal(
            belief.addEvidence(
                'enemy','order',input,'turn-1'
            ),
            true
        );

        const result=belief.get('enemy');

        equalPosterior(result,expected);

        assert.equal(result.evidenceCount,1);
        assert.equal(result.deferredCount,0);
        assert.equal(result.contradictions,0);
    });
}

check('Coverage deferral retained',()=>{
    const belief=create();
    const before=belief.get('enemy');

    belief.addEvidence(
        'enemy','order',
        options({
            candidateCoverageConfirmed:false
        }),
        'turn-1'
    );

    const result=belief.get('enemy');

    equalPosterior(result,before);

    assert.equal(result.deferredCount,1);
    assert.equal(result.contradictions,0);

    assert.equal(
        result.deferredDetails[0].reason,
        'candidate-coverage-unconfirmed'
    );
});

check('Incomplete history deferral retained',()=>{
    const belief=create();
    const before=belief.get('enemy');

    belief.addEvidence(
        'enemy','order',
        options({
            completeEffectHistory:false
        }),
        'turn-1'
    );

    const result=belief.get('enemy');

    equalPosterior(result,before);
    assert.equal(result.deferredCount,1);
    assert.equal(result.contradictions,0);
});

check('Historical context remains immutable',()=>{
    const belief=create();
    const input=options();

    belief.addEvidence(
        'enemy','order',input,'turn-1'
    );

    const before=belief.get('enemy');

    input.trickRoom=true;
    input.own.status='par';
    input.enemyObserved.volatileEffects={
        embargo:{active:true}
    };

    belief.update('enemy',{
        hp:60,
        status:'par',
        boosts:{spe:-2}
    });

    equalPosterior(
        belief.get('enemy'),before
    );

    assert.equal(
        belief.get('enemy').deferredCount,0
    );
});

check('Duplicate evidence rejected',()=>{
    const belief=create();
    const input=options();

    belief.addEvidence(
        'enemy','order',input,'turn-1'
    );

    const before=belief.get('enemy');

    assert.equal(
        belief.addEvidence(
            'enemy','order',input,'turn-1'
        ),
        false
    );

    assert.deepEqual(
        belief.get('enemy'),before
    );
});

check('Multiple historical observations',()=>{
    const belief=create();

    const first=options();

    const second=options({
        turn:2,
        trickRoom:true
    });

    const expectedFirst=updateBuildsFromObservedOrder({
        ...first,
        builds:belief.get('enemy').builds
    });

    const expectedSecond=updateBuildsFromObservedOrder({
        ...second,
        builds:expectedFirst.builds
    });

    belief.addEvidence(
        'enemy','order',first,'turn-1'
    );

    belief.addEvidence(
        'enemy','order',second,'turn-2'
    );

    equalPosterior(
        belief.get('enemy'),expectedSecond
    );

    assert.equal(
        belief.get('enemy').evidenceCount,2
    );
});

check('Strict contradiction preserves prior',()=>{
    const belief=create({item:''});
    const before=belief.get('enemy');

    belief.addEvidence(
        'enemy','order',
        options({
            ownFirst:false,
            reliability:1,
            enemyObserved:{
                ability:'Pressure',
                item:'',
                volatileEffects:{}
            }
        }),
        'turn-1'
    );

    const result=belief.get('enemy');

    equalPosterior(result,before);

    assert.equal(result.contradictions,1);
    assert.equal(result.deferredCount,0);
});

check('Deferred evidence survives refresh',()=>{
    const belief=create({item:'Quick Claw'});
    const before=belief.get('enemy');

    belief.addEvidence(
        'enemy','order',
        options({
            enemyObserved:{
                ability:'Pressure',
                item:'Quick Claw',
                volatileEffects:{}
            }
        }),
        'turn-1'
    );

    belief.update('enemy',{
        hp:50,
        status:'par'
    });

    const result=belief.get('enemy');

    equalPosterior(result,before);
    assert.equal(result.deferredCount,1);
    assert.equal(result.contradictions,0);
});

for(const compressionEnabled of [false,true]){
    check(
        'Adaptive integration compression='+compressionEnabled,
        ()=>{
            const belief=new AdaptiveHiddenPowerBelief({
                compressionEnabled
            });

            belief.update('enemy',{
                ...initial,
                moves:['Hidden Power Ice']
            });

            const input=options({
                candidateCoverageConfirmed:false
            });

            const before=belief.get('enemy');

            belief.addEvidence(
                'enemy','order',input,'turn-1'
            );

            const result=belief.get('enemy');

            equalPosterior(result,before);

            assert.equal(result.deferredCount,1);
            assert.equal(result.contradictions,0);

            assert.equal(
                result.explorationStage,
                before.explorationStage
            );

            belief.update('enemy',{
                hp:75,
                status:'par'
            });

            const refreshed=belief.get('enemy');

            equalPosterior(refreshed,before);
            assert.equal(refreshed.deferredCount,1);
        }
    );
}

console.log('Observed belief scenarios:',count);
console.log('GEN4 OBSERVED BELIEF: PASS');
