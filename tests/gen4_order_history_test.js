'use strict';

const assert=require('node:assert/strict');
const {EnemyBelief}=require('../src/enemy_belief');
const {
    AdaptiveHiddenPowerBelief
}=require('../src/enemy_hidden_power_adaptive');
const {
    updateBuildsFromOrder
}=require('../src/enemy_order_inference');

const own={
    species:'Garchomp',
    level:50,
    nature:'Jolly',
    evs:{atk:252,spe:252}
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
            boosts:structuredClone(observed.boosts || {}),
            curHP:Math.ceil(165*(observed.hp ?? 100)/100)
        }
    }));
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

function check(name,fn){
    fn();
    console.log(name+': PASS');
}

const scenarios=[
    ['Trick Room',{trickRoom:true}],
    ['Own Tailwind',{ownContext:{tailwind:true}}],
    ['Enemy Tailwind',{enemyContext:{tailwind:true}}],
    ['Embargo',{enemyContext:{embargo:true}}],
    ['Gastro Acid',{enemyContext:{gastroacid:true}}],
    ['Normal',{}]
];

for(const [name,context] of scenarios){
    check(name+' historical replay',()=>{
        const belief=new EnemyBelief({
            buildEstimator:estimator
        });

        belief.update('enemy',initial);

        const options={
            own:structuredClone(own),
            ownFirst:true,
            mechanics:'gen4',
            reliability:0.98,
            ...structuredClone(context)
        };

        const expected=updateBuildsFromOrder({
            ...options,
            builds:estimator(initial)
        });

        assert.equal(
            belief.addEvidence(
                'enemy','order',options,'turn-1'
            ),
            true
        );

        equalPosterior(
            belief.get('enemy'),expected
        );

        options.own.status='par';
        options.trickRoom=!options.trickRoom;
        options.enemyContext={tailwind:true};
        options.ownContext={embargo:true};

        belief.update('enemy',{
            hp:60,
            status:'par',
            boosts:{spe:-2}
        });

        equalPosterior(
            belief.get('enemy'),expected
        );

        assert.equal(
            belief.get('enemy').evidenceCount,1
        );

        assert.equal(
            belief.get('enemy').contradictions,0
        );

        assert.equal(
            belief.get('enemy').deferredCount,0
        );
    });
}

check('Multiple historical contexts',()=>{
    const belief=new EnemyBelief({
        buildEstimator:estimator
    });

    belief.update('enemy',initial);

    const first={
        own,
        ownFirst:true,
        mechanics:'gen4',
        trickRoom:false
    };

    const second={
        own,
        ownFirst:true,
        mechanics:'gen4',
        trickRoom:true
    };

    const expectedFirst=updateBuildsFromOrder({
        ...first,
        builds:estimator(initial)
    });

    const expectedSecond=updateBuildsFromOrder({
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
        belief.addEvidence(
            'enemy','order',second,'turn-2'
        ),
        false
    );

    assert.equal(
        belief.get('enemy').evidenceCount,2
    );
});

check('Historical item override',()=>{
    const belief=new EnemyBelief({
        buildEstimator:estimator
    });

    belief.update('enemy',{
        ...initial,item:'Choice Scarf'
    });

    const options={
        own,
        ownFirst:false,
        mechanics:'gen4'
    };

    belief.addEvidence(
        'enemy','order',options,'turn-1'
    );

    const expected=belief.get('enemy');

    belief.update('enemy',{item:''});

    equalPosterior(
        belief.get('enemy'),expected
    );

    assert.ok(
        belief.get('enemy').builds.every(
            b=>b.config.item===''
        )
    );
});

check('Deferred evidence history',()=>{
    const belief=new EnemyBelief({
        buildEstimator:estimator
    });

    belief.update('enemy',{
        ...initial,item:'Quick Claw'
    });

    const before=belief.get('enemy');

    const options={
        own,
        ownFirst:false,
        mechanics:'gen4'
    };

    belief.addEvidence(
        'enemy','order',options,'turn-1'
    );

    const result=belief.get('enemy');

    equalPosterior(result,before);

    assert.equal(result.evidenceCount,1);
    assert.equal(result.deferredCount,1);
    assert.equal(result.contradictions,0);

    assert.deepEqual(result.deferredDetails,[{
        type:'order',
        eventId:'turn-1',
        reason:'unresolved-action-order',
        unresolvedCount:2
    }]);

    belief.update('enemy',{
        hp:50,
        item:'',
        status:'par'
    });

    const refreshed=belief.get('enemy');

    equalPosterior(refreshed,before);
    assert.equal(refreshed.deferredCount,1);

    refreshed.deferredDetails[0].reason='modified';

    assert.equal(
        belief.get('enemy').deferredDetails[0].reason,
        'unresolved-action-order'
    );
});

for(const compressionEnabled of [false,true]){
    check(
        'Adaptive replay compression='+compressionEnabled,
        ()=>{
            const belief=new AdaptiveHiddenPowerBelief({
                compressionEnabled
            });

            belief.update('enemy',{
                ...initial,
                moves:['Hidden Power Ice']
            });

            const options={
                own:structuredClone(own),
                ownFirst:true,
                mechanics:'gen4',
                trickRoom:true,
                enemyContext:{tailwind:true}
            };

            const before=belief.get('enemy');

            const expected=updateBuildsFromOrder({
                ...options,
                builds:before.builds
            });

            belief.addEvidence(
                'enemy','order',options,'turn-1'
            );

            equalPosterior(
                belief.get('enemy'),expected
            );

            options.trickRoom=false;
            options.enemyContext.tailwind=false;

            belief.update('enemy',{
                hp:75,
                status:'par',
                boosts:{spe:-1}
            });

            const result=belief.get('enemy');

            equalPosterior(result,expected);
            assert.equal(result.evidenceCount,1);
            assert.equal(result.deferredCount,0);
        }
    );
}

check('Adaptive deferred history',()=>{
    const belief=new AdaptiveHiddenPowerBelief();

    belief.update('enemy',{
        ...initial,
        item:'Quick Claw'
    });

    const before=belief.get('enemy');

    belief.addEvidence(
        'enemy','order',{
            own,
            ownFirst:false,
            mechanics:'gen4'
        },'turn-1'
    );

    const result=belief.get('enemy');

    equalPosterior(result,before);
    assert.equal(result.deferredCount,1);
    assert.equal(result.contradictions,0);
});

console.log('GEN4 ORDER HISTORY: PASS');
