'use strict';

const assert=require('node:assert/strict');
const {Dex}=require('pokemon-showdown');

const {
    buildLiveOrderInput
}=require('../src/gen4_live_order_input');

const {
    LiveEnemyInference
}=require('../src/live_enemy_inference');

const dex=Dex.mod('gen4');

const own='p1a: Garchomp';
const enemy='p2a: Zapdos';

const request={
    side:{
        pokemon:[{
            ident:'p1: Garchomp',
            details:'Garchomp, L50',
            condition:'184/184',
            stats:{
                atk:182,def:115,
                spa:90,spd:105,spe:169
            },
            ability:'sandveil',
            item:''
        }]
    }
};

const event={
    type:'order',
    id:'order-test',
    turn:1,
    ownFirst:true,
    context:{
        own:{
            species:'Garchomp',
            ability:'Sand Veil',
            item:''
        },
        ownObserved:{
            ability:null,
            item:null,
            volatileEffects:{}
        },
        enemy:{
            species:'Zapdos',
            ability:null,
            item:null,
            volatileEffects:{}
        },
        weather:null,
        field:{},
        sideConditions:{p1:{},p2:{}}
    }
};

const defaults={
    event,
    side:'p1',
    ownMove:dex.moves.get('Dragon Claw'),
    enemyMove:dex.moves.get('Thunderbolt')
};

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

check('Observed mode is safe default',()=>{
    assert.equal(
        new LiveEnemyInference('p1').orderMechanics,
        'gen4-observed'
    );
});

check('Legacy requires explicit selection',()=>{
    assert.equal(
        new LiveEnemyInference('p1',{
            orderMechanics:'legacy'
        }).orderMechanics,
        'legacy'
    );
});

check('Invalid mode rejected',()=>{
    assert.throws(()=>new LiveEnemyInference('p1',{
        orderMechanics:'invalid'
    }));
});

check('Observed mode input',()=>{
    const r=buildLiveOrderInput(defaults);

    assert.equal(r.mechanics,'gen4-observed');
    assert.equal(r.turn,1);
    assert.equal(r.ownFirst,true);
    assert.equal(r.ownPriority,0);
    assert.equal(r.enemyPriority,0);
});

check('Unknown field remains unknown',()=>{
    const r=buildLiveOrderInput(defaults);

    assert.equal(r.weather,null);
    assert.equal(r.trickRoom,null);
    assert.equal(r.ownTailwind,null);
    assert.equal(r.enemyTailwind,null);
});

check('Unknown enemy item remains unknown',()=>{
    const r=buildLiveOrderInput(defaults);

    assert.equal(r.enemyObserved.item,null);
    assert.equal(r.enemyObserved.ability,null);
});

check('Own request information retained',()=>{
    const r=buildLiveOrderInput(defaults);

    assert.equal(r.ownObserved.item,'');
    assert.equal(r.ownObserved.ability,'Sand Veil');
});

check('Unverified flags cannot authorize update',()=>{
    const r=buildLiveOrderInput({
        ...defaults,
        candidateCoverageConfirmed:true,
        completeEffectHistory:true
    });

    assert.equal(r.candidateCoverageConfirmed,false);
    assert.equal(r.completeEffectHistory,false);
});

check('Missing own observation rejected',()=>{
    const e=structuredClone(event);
    delete e.context.ownObserved;

    assert.equal(
        buildLiveOrderInput({
            ...defaults,event:e
        }),
        null
    );
});

check('Invalid turn rejected',()=>{
    assert.equal(
        buildLiveOrderInput({
            ...defaults,
            event:{...event,turn:0}
        }),
        null
    );
});

check('Input immutability',()=>{
    const before=structuredClone(event);
    const r=buildLiveOrderInput(defaults);

    r.enemyObserved.item='modified';
    r.ownObserved.ability='modified';

    assert.deepEqual(event,before);
});

function createLive(){
    const live=new LiveEnemyInference('p1',{
        orderMechanics:'gen4-observed'
    });

    live.updateRequest(request);

    live.observe(
        '|switch|'+own+'|Garchomp, L50|184/184'
    );

    live.observe(
        '|switch|'+enemy+'|Zapdos, L50|100/100'
    );

    live.observe('|turn|1');

    return live;
}

function playTurn(live,turn){
    live.observe(
        '|move|'+own+'|Dragon Claw|'+enemy
    );

    live.observe(
        '|move|'+enemy+'|Thunderbolt|'+own
    );

    live.observe('|turn|'+(turn+1));
}

check('Live observation is stored but deferred',()=>{
    const live=createLive();

    playTurn(live,1);

    const result=live.belief.get(enemy);

    assert.ok(result);
    assert.equal(result.evidenceCount,1);
    assert.equal(result.deferredCount,1);
    assert.equal(result.contradictions,0);
    assert.equal(live.stats.orderDeferred,1);
    assert.equal(live.stats.orderAccepted,0);
    assert.equal(live.stats.errors,0);
});

check('Deferred observations preserve probabilities',()=>{
    const live=createLive();

    playTurn(live,1);

    const before=live.belief.get(enemy);

    playTurn(live,2);

    const after=live.belief.get(enemy);

    assert.deepEqual(
        after.builds,before.builds
    );

    assert.equal(after.evidenceCount,2);
    assert.equal(after.deferredCount,2);
    assert.equal(live.stats.orderDeferred,2);
    assert.equal(live.stats.orderAccepted,0);
    assert.equal(live.stats.errors,0);
});

check('Unsafe activation is not accepted',()=>{
    const live=createLive();

    live.observe(
        '|-activate|'+enemy+'|item: Quick Claw'
    );

    playTurn(live,1);

    assert.equal(live.stats.orderAccepted,0);
    assert.equal(live.stats.orderDeferred,0);
    assert.equal(live.stats.errors,0);
});

console.log('Live order input scenarios:',count);
console.log('GEN4 LIVE ORDER INPUT: PASS');
