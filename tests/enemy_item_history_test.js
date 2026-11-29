'use strict';

const assert=require('node:assert/strict');

const {EnemyBelief}=require('../src/enemy_belief');

const {
    AdaptiveHiddenPowerBelief
}=require('../src/enemy_hidden_power_adaptive');

const {
    estimateHiddenPowerAwareBuilds
}=require('../src/enemy_hidden_power_estimator');

const {
    updateBuildsFromDamage
}=require('../src/enemy_damage_inference');

const {predictDamage}=require('../src/damage');

const observed={
    species:'Zapdos',
    ability:'Pressure',
    item:'Life Orb',
    moves:['Thunderbolt','Hidden Power Ice'],
    hp:{percent:100},
    status:'',
    boosts:{}
};

const own={
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    item:'',
    evs:{}
};

const truth=estimateHiddenPowerAwareBuilds(
    observed
)[0];

function damage(item){
    return predictDamage({
        attacker:{...truth.config,item},
        defender:own,
        move:'Thunderbolt'
    }).max;
}

const beforeDamage=damage('Life Orb');
const afterDamage=damage('');

assert.ok(beforeDamage>afterDamage);

const evidence1={
    own,
    enemyMove:'Thunderbolt',
    observedDamage:beforeDamage
};

const evidence2={
    own,
    enemyMove:'Thunderbolt',
    observedDamage:afterDamage
};

let maxError=0;

function compare(actual,expected){
    assert.equal(actual.length,expected.length);

    const map=new Map(
        expected.map(b=>[
            b.candidateId,b.probability
        ])
    );

    for(const b of actual){
        assert.ok(map.has(b.candidateId));

        const error=Math.abs(
            b.probability-map.get(b.candidateId)
        );

        maxError=Math.max(maxError,error);

        assert.ok(error<1e-12);
    }

    assert.ok(Math.abs(
        actual.reduce(
            (s,b)=>s+b.probability,0
        )-1
    )<1e-9);
}

function reference(currentItem,evidence){
    let builds=estimateHiddenPowerAwareBuilds({
        ...observed,
        item:currentItem
    });

    for(const e of evidence){
        const result=updateBuildsFromDamage({
            ...e.options,
            builds:builds.map(b=>({
                ...b,
                config:{
                    ...b.config,
                    item:e.item
                }
            }))
        });

        assert.equal(result.contradiction,false);

        const map=new Map(
            result.builds.map(b=>[
                b.candidateId,b.probability
            ])
        );

        builds=builds.map(b=>({
            ...b,
            probability:map.get(b.candidateId)
        }));
    }

    return builds;
}

function run(belief,label){
    belief.update('enemy',observed);

    assert.equal(
        belief.addEvidence(
            'enemy','damage',evidence1,'before'
        ),
        true
    );

    assert.equal(
        belief.get('enemy').contradictions,0
    );

    belief.update('enemy',{item:''});

    const removed=belief.get('enemy');

    assert.equal(removed.contradictions,0);

    assert.ok(
        removed.builds.every(
            b=>!b.config.item
        )
    );

    compare(
        removed.builds,
        reference('',[
            {item:'Life Orb',options:evidence1}
        ])
    );

    assert.equal(
        belief.addEvidence(
            'enemy','damage',evidence2,'after'
        ),
        true
    );

    belief.update('enemy',{
        item:'Leftovers'
    });

    const final=belief.get('enemy');

    assert.equal(final.contradictions,0);
    assert.equal(final.evidenceCount,2);

    assert.ok(
        final.builds.every(
            b=>b.config.item==='Leftovers'
        )
    );

    compare(
        final.builds,
        reference('Leftovers',[
            {item:'Life Orb',options:evidence1},
            {item:'',options:evidence2}
        ])
    );

    console.log(label+': PASS');

    return final;
}

const direct=run(
    new EnemyBelief({
        buildEstimator:estimateHiddenPowerAwareBuilds
    }),
    'Direct item history'
);

const adaptive=run(
    new AdaptiveHiddenPowerBelief(),
    'Adaptive item history'
);

const compressed=run(
    new AdaptiveHiddenPowerBelief({
        compressionEnabled:true
    }),
    'Compression enabled item history'
);

compare(direct.builds,adaptive.builds);
compare(direct.builds,compressed.builds);

console.log('Life Orb damage:',beforeDamage);
console.log('No item damage:',afterDamage);
console.log('Maximum posterior error:',maxError);
console.log('Historical item preservation: PASS');
console.log('Item removal: PASS');
console.log('Item replacement: PASS');
console.log('Current item restoration: PASS');
console.log('ITEM HISTORY TEST: PASS');
