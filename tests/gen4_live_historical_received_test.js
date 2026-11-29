'use strict';

const assert=require('node:assert/strict');

const {
    LiveEnemyInference
}=require('../src/live_enemy_inference');

const {
    EnemyBelief
}=require('../src/enemy_belief');

const {
    Dex
}=require('pokemon-showdown');

const dex=Dex.mod('gen4');

const key='p2a: Infernape';

let checks=0;

function check(name,fn){

    fn();
    checks++;

    console.log(name+': PASS');
}

function observation(){

    return {
        species:'Infernape',
        level:50,
        hp:{percent:100},
        item:'Life Orb',
        ability:'Blaze',
        status:'',
        boosts:{},
        moves:['Flamethrower']
    };
}

function fixture(id='damage-1'){

    return {
        type:'damage',
        id,
        move:'Flamethrower',
        damage:50,

        context:{
            enemyIdent:key,
            ownIdent:'p1a: Snorlax',

            own:{
                species:'Snorlax',
                level:50
            },

            enemy:observation(),

            weather:'',
            field:{},
            sideConditions:{
                p1:{},
                p2:{}
            },

            historical:{
                sequence:10,

                snapshot:{
                    hp:{percent:100},
                    itemKnown:true,
                    item:'Life Orb',
                    abilityKnown:true,
                    ability:'Blaze',
                    status:'',
                    boosts:{},
                    volatileEffects:{}
                },

                itemContinuityConfirmed:false,
                abilityContinuityConfirmed:false
            }
        }
    };
}

function enabled(options={}){

    return new LiveEnemyInference(
        'p1',
        {
            historicalTracking:true,
            ...options
        }
    );
}

function initialize(live){

    live.belief.update(key,observation());
    live.keys.add(key);
}

function record(live){

    return live.belief.records.get(key);
}

function result(live){

    return live.belief.get(key);
}

check('D1: Default route remains disabled',()=>{

    const live=new LiveEnemyInference('p1');

    assert.equal(live.historicalTracking,false);

    let calls=0;

    live.processHistoricalReceivedDamage=()=>{
        calls++;
    };

    const event=fixture();

    // Intercept legacy evaluation to isolate routing.
    live.belief.addEvidence=(
        key,type,options,eventId
    )=>{

        assert.equal(type,'damage');

        assert.notEqual(
            options.mechanics,
            'gen4-historical'
        );

        return false;
    };

    live.process(event);

    assert.equal(calls,0);
});

check('D2: Opt-in routes received damage',()=>{

    const live=enabled();

    live.process(fixture());

    const r=result(live);

    assert.equal(r.evidenceCount,1);
    assert.equal(r.deferredCount,1);
    assert.equal(r.contradictions,0);

    assert.equal(
        record(live).evidence[0].options.mechanics,
        'gen4-historical'
    );
});

check('D3: Deferred evidence is not accepted damage',()=>{

    const live=enabled();

    live.process(fixture());

    assert.equal(live.stats.damageAccepted,0);
    assert.equal(live.stats.historicalDamageStored,1);
    assert.equal(live.stats.historicalDamageDeferred,1);
});

check('D4: Existing probability distribution preserved',()=>{

    const live=enabled();

    initialize(live);

    const before=result(live).builds;

    live.process(fixture());

    assert.deepEqual(
        result(live).builds,
        before
    );
});

check('D5: No historical calculation dispatched',()=>{

    const live=enabled();

    live.process(fixture());

    assert.equal(
        result(live).historicalReplayBudget.used,
        0
    );
});

check('D6: No coverage or continuity promotion',()=>{

    const live=enabled();

    live.process(fixture());

    const options=
        record(live).evidence[0].options;

    for(const flag of [
        'candidateCoverageConfirmed',
        'completeContext',
        'itemContinuityConfirmed',
        'abilityContinuityConfirmed'
    ]){

        assert.equal(options[flag],false);
    }
});

check('D7: Missing history does not fall back',()=>{

    const live=enabled();

    const event=fixture();

    delete event.context.historical;

    live.process(event);

    assert.equal(result(live),null);
    assert.equal(live.stats.damageAccepted,0);
    assert.equal(live.stats.historicalDamageSkipped,1);
    assert.equal(live.stats.skipped,1);
});

check('D8: Invalid damage skipped',()=>{

    const live=enabled();

    const event=fixture();

    event.damage=0;

    live.process(event);

    assert.equal(result(live),null);
    assert.equal(live.stats.historicalDamageSkipped,1);
});

check('D9: Unsupported move skipped',()=>{

    const live=enabled();

    const event=fixture();

    event.move='Protect';

    live.process(event);

    assert.equal(result(live),null);
    assert.equal(live.stats.historicalDamageSkipped,1);
});

check('D10: Duplicate event rejected',()=>{

    const live=enabled();

    live.process(fixture());

    const before=result(live);

    live.process(fixture());

    assert.deepEqual(
        result(live),
        before
    );

    assert.equal(live.stats.duplicates,1);
    assert.equal(live.stats.historicalDamageStored,1);
    assert.equal(live.stats.historicalDamageDeferred,1);
});

check('D11: Multiple distinct observations stored',()=>{

    const live=enabled();

    live.process(fixture('damage-1'));
    live.process(fixture('damage-2'));
    live.process(fixture('damage-3'));

    const r=result(live);

    assert.equal(r.evidenceCount,3);
    assert.equal(r.deferredCount,3);
    assert.equal(r.contradictions,0);

    assert.equal(live.stats.historicalDamageStored,3);
    assert.equal(live.stats.historicalDamageDeferred,3);
    assert.equal(live.stats.damageAccepted,0);
});

check('D12: Historical snapshot preserved',()=>{

    const live=enabled();

    const event=fixture();

    event.context.enemy.item='Leftovers';

    live.process(event);

    const options=
        record(live).evidence[0].options;

    assert.equal(
        options.snapshot.item,
        'Life Orb'
    );
});

check('D13: Current belief not overwritten by history',()=>{

    const live=enabled();

    live.belief.update(key,{
        ...observation(),
        item:'Leftovers',
        hp:{percent:70}
    });

    const before=result(live);

    live.process(fixture());

    const after=result(live);

    assert.deepEqual(
        after.observed,
        before.observed
    );

    assert.deepEqual(
        after.builds,
        before.builds
    );
});

check('D14: Event input remains unchanged',()=>{

    const live=enabled();

    const event=fixture();
    const before=structuredClone(event);

    live.process(event);

    assert.deepEqual(event,before);
});

check('D15: Stored snapshot isolated',()=>{

    const live=enabled();

    const event=fixture();

    live.process(event);

    event.context.historical.snapshot.item=
        'Choice Scarf';

    assert.equal(
        record(live).evidence[0]
            .options.snapshot.item,
        'Life Orb'
    );
});

check('D16: Replay budget configuration preserved',()=>{

    const live=enabled({
        maxHistoricalReplayEvaluations:5
    });

    live.process(fixture());

    const budget=result(live).historicalReplayBudget;

    assert.equal(budget.limit,5);
    assert.equal(budget.used,0);
    assert.equal(budget.remaining,5);
});

check('D17: Dealt damage still uses existing route',()=>{

    const live=enabled();

    let calls=0;

    live.processDealtDamage=event=>{

        calls++;

        assert.equal(event.type,'dealtDamage');
    };

    const event=fixture();

    event.type='dealtDamage';

    live.process(event);

    assert.equal(calls,1);
    assert.equal(live.stats.historicalDamageStored,0);
});

check('D18: Independent live instances',()=>{

    const a=enabled();
    const b=enabled();

    a.process(fixture());

    assert.equal(result(b),null);
    assert.equal(b.stats.historicalDamageStored,0);

    b.process(fixture());

    assert.deepEqual(
        result(a),
        result(b)
    );
});

check('D19: Historical route retains existing engine',()=>{

    const live=enabled();

    assert.equal(
        live.belief.constructor,
        EnemyBelief
    );

    assert.equal(
        live.orderMechanics,
        'gen4-observed'
    );
});

check('D20: Snapshot exposes deferred evidence',()=>{

    const live=enabled();

    live.process(fixture());

    const snapshot=live.snapshot();

    assert.equal(snapshot.length,1);
    assert.equal(snapshot[0].key,key);
    assert.equal(snapshot[0].evidenceCount,1);
    assert.equal(snapshot[0].deferredCount,1);
});

check('D21: No legacy double evaluation',()=>{

    const live=enabled();

    const original=
        live.belief.addEvidence.bind(live.belief);

    let calls=0;

    live.belief.addEvidence=(
        key,type,options,eventId
    )=>{

        calls++;

        assert.equal(
            options.mechanics,
            'gen4-historical'
        );

        return original(
            key,type,options,eventId
        );
    };

    live.process(fixture());

    assert.equal(calls,1);
});

check('D22: Direct historical route rejects invalid move',()=>{

    const live=enabled();

    live.processHistoricalReceivedDamage(
        fixture(),
        dex.moves.get('Protect')
    );

    assert.equal(result(live),null);
    assert.equal(live.stats.historicalDamageSkipped,1);
});

assert.equal(checks,22);

console.log(
    'Historical received damage checks:',
    checks+'/22 PASS'
);

console.log('HISTORICAL RECEIVED DAMAGE: PASS');
