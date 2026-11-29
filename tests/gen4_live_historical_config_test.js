'use strict';

const assert=require('node:assert/strict');

const {
    LiveEnemyInference
}=require('../src/live_enemy_inference');

const {
    EnemyBelief
}=require('../src/enemy_belief');

const {
    AdaptiveItemBelief
}=require('../src/gen4_adaptive_item_belief');

let checks=0;

function check(name,fn){

    fn();

    checks++;

    console.log(name+': PASS');
}

check('C1: Default tracking disabled',()=>{

    const live=new LiveEnemyInference('p1');

    assert.equal(live.historicalTracking,false);
    assert.equal(live.context.historicalTracking,false);
});

check('C2: Explicit tracking enabled',()=>{

    const live=new LiveEnemyInference(
        'p1',
        {historicalTracking:true}
    );

    assert.equal(live.historicalTracking,true);
    assert.equal(live.context.historicalTracking,true);
});

check('C3: Explicit tracking disabled',()=>{

    const live=new LiveEnemyInference(
        'p1',
        {historicalTracking:false}
    );

    assert.equal(live.historicalTracking,false);
    assert.equal(live.context.historicalTracking,false);
});

check('C4: Invalid tracking flags rejected',()=>{

    for(const value of [
        null,0,1,'true','false',{},[]
    ]){

        assert.throws(
            ()=>new LiveEnemyInference(
                'p1',
                {historicalTracking:value}
            ),
            /Invalid live historical tracking flag/
        );
    }
});

check('C5: Default replay budget',()=>{

    const live=new LiveEnemyInference('p1');

    assert.equal(
        live.maxHistoricalReplayEvaluations,
        20000
    );

    assert.equal(
        live.belief.maxHistoricalReplayEvaluations,
        20000
    );
});

check('C6: Custom replay budget propagated',()=>{

    const live=new LiveEnemyInference(
        'p1',
        {
            historicalTracking:true,
            maxHistoricalReplayEvaluations:123
        }
    );

    assert.equal(
        live.maxHistoricalReplayEvaluations,
        123
    );

    assert.equal(
        live.belief.maxHistoricalReplayEvaluations,
        123
    );
});

check('C7: Invalid replay budgets rejected',()=>{

    for(const value of [
        null,0,-1,1.5,'100',Infinity,NaN,
        Number.MAX_SAFE_INTEGER+1
    ]){

        assert.throws(
            ()=>new LiveEnemyInference(
                'p1',
                {maxHistoricalReplayEvaluations:value}
            ),
            /Invalid live historical replay budget/
        );
    }
});

check('C8: Minimum valid replay budget',()=>{

    const live=new LiveEnemyInference(
        'p1',
        {maxHistoricalReplayEvaluations:1}
    );

    assert.equal(
        live.belief.maxHistoricalReplayEvaluations,
        1
    );
});

check('C9: Default order mechanics preserved',()=>{

    const live=new LiveEnemyInference(
        'p1',
        {historicalTracking:true}
    );

    assert.equal(
        live.orderMechanics,
        'gen4-observed'
    );
});

check('C10: Legacy order option preserved',()=>{

    const live=new LiveEnemyInference(
        'p1',
        {
            historicalTracking:true,
            orderMechanics:'legacy'
        }
    );

    assert.equal(live.orderMechanics,'legacy');
});

check('C11: Invalid order mechanics rejected',()=>{

    assert.throws(
        ()=>new LiveEnemyInference(
            'p1',
            {
                historicalTracking:true,
                orderMechanics:'invalid'
            }
        ),
        /Invalid live order mechanics/
    );
});

check('C12: Existing belief engine preserved',()=>{

    for(const historicalTracking of [false,true]){

        const live=new LiveEnemyInference(
            'p1',
            {historicalTracking}
        );

        assert.equal(
            live.belief.constructor,
            EnemyBelief
        );

        assert.equal(
            live.belief instanceof AdaptiveItemBelief,
            false
        );
    }
});

check('C13: Independent instance configuration',()=>{

    const a=new LiveEnemyInference(
        'p1',
        {
            historicalTracking:true,
            maxHistoricalReplayEvaluations:10
        }
    );

    const b=new LiveEnemyInference('p1');

    assert.notEqual(a.context,b.context);
    assert.notEqual(a.belief,b.belief);

    assert.equal(a.historicalTracking,true);
    assert.equal(b.historicalTracking,false);

    assert.equal(
        a.belief.maxHistoricalReplayEvaluations,
        10
    );

    assert.equal(
        b.belief.maxHistoricalReplayEvaluations,
        20000
    );
});

check('C14: Default observation does not record history',()=>{

    const live=new LiveEnemyInference('p1');

    live.observe(
        '|switch|p2a: Bronzong|Bronzong, L50|100/100'
    );

    assert.deepEqual(
        live.context.getHistoricalTimeline(
            'p2a: Bronzong'
        ),
        []
    );
});

check('C15: Opt-in records opponent history',()=>{

    const live=new LiveEnemyInference(
        'p1',
        {historicalTracking:true}
    );

    live.observe(
        '|switch|p2a: Bronzong|Bronzong, L50|100/100'
    );

    const history=live.context.getHistoricalTimeline(
        'p2a: Bronzong'
    );

    assert.ok(history.length>0);

    assert.equal(
        history.at(-1).snapshot.hp.percent,
        100
    );
});

check('C16: Historical item reveal recorded',()=>{

    const live=new LiveEnemyInference(
        'p1',
        {historicalTracking:true}
    );

    live.observe(
        '|switch|p2a: Bronzong|Bronzong, L50|100/100'
    );

    live.observe(
        '|-item|p2a: Bronzong|Leftovers'
    );

    const history=live.context.getHistoricalTimeline(
        'p2a: Bronzong'
    );

    assert.equal(
        history.at(-1).snapshot.item,
        'Leftovers'
    );

    assert.equal(
        history.at(-1).snapshot.itemKnown,
        true
    );
});

check('C17: Tracking does not certify continuity',()=>{

    const live=new LiveEnemyInference(
        'p1',
        {historicalTracking:true}
    );

    live.observe(
        '|switch|p2a: Bronzong|Bronzong, L50|100/100'
    );

    live.observe('|turn|1');

    const history=live.context.getHistoricalTimeline(
        'p2a: Bronzong'
    );

    assert.ok(history.length>=2);

    const result=live.context.getHistoricalContinuity(
        'p2a: Bronzong',
        {
            fromSequence:history[0].sequence,
            toSequence:history.at(-1).sequence
        }
    );

    assert.equal(
        result.itemContinuityConfirmed,
        false
    );

    assert.equal(
        result.abilityContinuityConfirmed,
        false
    );
});

check('C18: Tracking does not create damage evidence',()=>{

    const live=new LiveEnemyInference(
        'p1',
        {historicalTracking:true}
    );

    live.observe(
        '|switch|p2a: Bronzong|Bronzong, L50|100/100'
    );

    live.observe(
        '|-item|p2a: Bronzong|Leftovers'
    );

    live.observe('|turn|1');

    assert.equal(live.stats.damageAccepted,0);
    assert.equal(live.stats.dealtDamageAccepted,0);
    assert.equal(live.stats.errors,0);

    assert.deepEqual(live.snapshot(),[]);
});

check('C19: Observation works from either side',()=>{

    const live=new LiveEnemyInference(
        'p2',
        {historicalTracking:true}
    );

    live.observe(
        '|switch|p1a: Garchomp|Garchomp, L50|100/100'
    );

    assert.ok(
        live.context.getHistoricalTimeline(
            'p1a: Garchomp'
        ).length>0
    );
});

check('C20: Existing default state preserved',()=>{

    const a=new LiveEnemyInference('p1');

    const b=new LiveEnemyInference(
        'p1',
        {historicalTracking:true}
    );

    assert.deepEqual(a.stats,b.stats);
    assert.deepEqual(a.snapshot(),b.snapshot());

    assert.equal(a.lastError,null);
    assert.equal(b.lastError,null);
});

assert.equal(checks,20);

console.log(
    'Live historical configuration checks:',
    checks+'/20 PASS'
);

console.log('LIVE HISTORICAL CONFIGURATION: PASS');
