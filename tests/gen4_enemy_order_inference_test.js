'use strict';

const assert=require('node:assert/strict');

const {
    updateBuildsFromOrder
}=require('../src/enemy_order_inference');

const own={
    species:'Garchomp',
    level:50,
    nature:'Jolly',
    evs:{atk:252,spe:252}
};

function candidate(id,options={},probability=0.5){
    return {
        candidateId:id,
        name:id,
        probability,
        config:{
            species:'Zapdos',
            level:50,
            nature:'Timid',
            evs:{spa:252,spe:252},
            ...options
        }
    };
}

const normal=[
    candidate('normal'),
    candidate('scarf',{item:'Choice Scarf'})
];

const before=structuredClone({own,normal});

function evaluate(builds,options={}){
    return updateBuildsFromOrder({
        builds,
        own,
        ownFirst:true,
        reliability:0.98,
        mechanics:'gen4',
        ...options
    });
}

function probability(result,id){
    return result.builds.find(
        b=>b.candidateId===id
    ).probability;
}

function close(actual,expected){
    assert.ok(
        Math.abs(actual-expected)<1e-12,
        actual+' != '+expected
    );
}

function normalized(result){
    close(
        result.builds.reduce(
            (sum,b)=>sum+b.probability,0
        ),
        1
    );

    assert.ok(result.builds.every(
        b=>Number.isFinite(b.probability) &&
           b.probability>=0
    ));
}

function check(name,fn){
    fn();
    console.log(name+': PASS');
}

check('Normal speed evidence',()=>{
    const r=evaluate(normal);
    close(probability(r,'normal'),0.98);
    close(probability(r,'scarf'),0.02);
    normalized(r);
});

check('Enemy first',()=>{
    const r=evaluate(normal,{ownFirst:false});
    close(probability(r,'normal'),0.02);
    close(probability(r,'scarf'),0.98);
});

check('Trick Room',()=>{
    const r=evaluate(normal,{trickRoom:true});
    close(probability(r,'normal'),0.02);
    close(probability(r,'scarf'),0.98);
});

check('Own priority',()=>{
    const r=evaluate(normal,{ownPriority:1});
    close(probability(r,'normal'),0.5);
    close(probability(r,'scarf'),0.5);
});

check('Enemy Tailwind',()=>{
    const r=evaluate(normal,{
        enemyContext:{tailwind:true}
    });

    close(probability(r,'normal'),0.5);
    close(probability(r,'scarf'),0.5);
});

check('Own Tailwind',()=>{
    const r=evaluate(normal,{
        ownContext:{tailwind:true}
    });

    close(probability(r,'normal'),0.5);
    close(probability(r,'scarf'),0.5);
});

check('Embargo',()=>{
    const r=evaluate(normal,{
        enemyContext:{embargo:true}
    });

    close(probability(r,'normal'),0.5);
    close(probability(r,'scarf'),0.5);
});

const forced=[
    candidate('scarf',{item:'Choice Scarf'}),
    candidate('tail',{item:'Lagging Tail'})
];

check('Forced order item inference',()=>{
    const r=evaluate(forced);
    close(probability(r,'tail'),0.98);
    close(probability(r,'scarf'),0.02);
});

const activation=[
    candidate('normal'),
    candidate('claw',{item:'Quick Claw'})
];

check('Unknown activation preserves all priors',()=>{
    const r=evaluate(activation);

    assert.equal(r.deferred,true);
    assert.equal(r.contradiction,false);
    assert.equal(r.unresolvedCount,1);
    assert.deepEqual(r.builds,activation);
    assert.notEqual(r.builds,activation);
});

check('Known inactive Quick Claw',()=>{
    const r=evaluate(activation,{
        enemyContext:{activation:'inactive'}
    });

    assert.notEqual(r.deferred,true);
    close(probability(r,'normal'),0.5);
    close(probability(r,'claw'),0.5);
});

check('Known active Quick Claw candidate',()=>{
    const r=evaluate([
        candidate('claw',{item:'Quick Claw'},1)
    ],{
        ownFirst:false,
        enemyContext:{activation:'active'}
    });

    assert.notEqual(r.deferred,true);
    close(probability(r,'claw'),1);
    close(r.builds[0].predictedOwnFirst,0);
});

check('Suppressed Quick Claw',()=>{
    const r=evaluate(activation,{
        enemyContext:{embargo:true}
    });

    assert.notEqual(r.deferred,true);
    close(probability(r,'normal'),0.5);
    close(probability(r,'claw'),0.5);
});

check('Unknown activation with different priority',()=>{
    const r=evaluate(activation,{ownPriority:1});

    assert.notEqual(r.deferred,true);
    close(probability(r,'normal'),0.5);
    close(probability(r,'claw'),0.5);
});

check('Zero mass unresolved candidate',()=>{
    const r=evaluate([
        candidate('normal',{},1),
        candidate('claw',{item:'Quick Claw'},0)
    ]);

    assert.notEqual(r.deferred,true);
    close(probability(r,'normal'),1);
    close(probability(r,'claw'),0);
    normalized(r);
});

check('Contradiction preserves prior',()=>{
    const r=evaluate(normal,{
        ownPriority:1,
        ownFirst:false,
        reliability:1
    });

    assert.equal(r.contradiction,true);
    assert.deepEqual(r.builds,normal);
});

check('Repeated evidence',()=>{
    const first=evaluate(normal);
    const second=evaluate(first.builds);

    assert.ok(
        probability(second,'normal')>
        probability(first,'normal')
    );

    normalized(second);
});

check('Speed tie',()=>{
    const r=evaluate([{
        candidateId:'tie',
        probability:1,
        config:structuredClone(own)
    }]);

    close(r.builds[0].predictedOwnFirst,0.5);
    close(r.builds[0].likelihood,0.5);
    normalized(r);
});

check('Legacy default compatibility',()=>{
    const input={builds:normal,own,ownFirst:true};

    assert.deepEqual(
        updateBuildsFromOrder(input),
        updateBuildsFromOrder({
            ...input,
            mechanics:'legacy'
        })
    );
});

check('Input immutability',()=>{
    assert.deepEqual({own,normal},before);
});

console.log('GEN4 ENEMY ORDER INFERENCE: PASS');
