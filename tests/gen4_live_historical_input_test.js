'use strict';

const assert=require('node:assert/strict');

const {
    buildLiveHistoricalInput
}=require('../src/gen4_live_historical_input');

const {
    EnemyBelief
}=require('../src/enemy_belief');

let checks=0;

function check(name,fn){
    fn();
    checks++;
    console.log(name+': PASS');
}

function fixture(type='damage'){

    return {
        type,
        id:'damage-1',
        move:'Flamethrower',
        damage:50,
        maxHP:100,
        beforeHP:100,
        afterHP:70,

        context:{
            own:{
                species:'Snorlax',
                level:50
            },

            enemy:{
                species:'Infernape',
                item:'Leftovers',
                ability:'Blaze'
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

function build(event){
    return buildLiveHistoricalInput({event});
}

check('T1: Received damage input',()=>{

    const r=build(fixture());

    assert.equal(r.type,'damage');
    assert.equal(r.eventId,'damage-1');
    assert.equal(r.historicalSequence,10);

    assert.equal(
        r.options.mechanics,
        'gen4-historical'
    );

    assert.equal(
        r.options.enemyMove,
        'Flamethrower'
    );

    assert.equal(r.options.observedDamage,50);
});

check('T2: Dealt damage input',()=>{

    const r=build(fixture('dealtDamage'));

    assert.equal(r.type,'dealtDamage');

    assert.equal(
        r.options.ownMove,
        'Flamethrower'
    );

    assert.equal(r.options.before,100);
    assert.equal(r.options.after,70);
});

check('T3: Historical item preserved',()=>{

    const r=build(fixture());

    assert.equal(
        r.options.snapshot.item,
        'Life Orb'
    );
});

check('T4: Unknown historical item preserved',()=>{

    const event=fixture();

    event.context.historical.snapshot.itemKnown=false;
    event.context.historical.snapshot.item=null;

    const r=build(event);

    assert.equal(
        r.options.snapshot.itemKnown,
        false
    );

    assert.equal(r.options.snapshot.item,null);
});

check('T5: Unknown ability preserved',()=>{

    const event=fixture();

    event.context.historical.snapshot.abilityKnown=false;
    event.context.historical.snapshot.ability=null;

    const r=build(event);

    assert.equal(
        r.options.snapshot.abilityKnown,
        false
    );

    assert.equal(
        r.options.snapshot.ability,
        null
    );
});

check('T6: Unknown status preserved',()=>{

    const event=fixture();

    event.context.historical.snapshot.status=null;

    assert.equal(
        build(event).options.snapshot.status,
        null
    );
});

check('T7: Historical boosts preserved',()=>{

    const event=fixture();

    event.context.historical.snapshot.boosts={
        atk:2,
        def:-1
    };

    assert.deepEqual(
        build(event).options.snapshot.boosts,
        {atk:2,def:-1}
    );
});

check('T8: Missing history rejected',()=>{

    const event=fixture();

    delete event.context.historical;

    assert.equal(build(event),null);
});

check('T9: Missing snapshot rejected',()=>{

    const event=fixture();

    delete event.context.historical.snapshot;

    assert.equal(build(event),null);
});

check('T10: Invalid sequence rejected',()=>{

    for(const sequence of [
        null,0,-1,1.5,'10'
    ]){

        const event=fixture();

        event.context.historical.sequence=sequence;

        assert.equal(build(event),null);
    }
});

check('T11: Unsupported event rejected',()=>{

    assert.equal(
        build(fixture('order')),
        null
    );
});

check('T12: Invalid damage rejected',()=>{

    for(const damage of [
        0,-1,1.5,null,'50',Infinity
    ]){

        const event=fixture();

        event.damage=damage;

        assert.equal(build(event),null);
    }
});

check('T13: Unsupported HP scale rejected',()=>{

    const event=fixture('dealtDamage');

    event.maxHP=180;

    assert.equal(build(event),null);
});

check('T14: Invalid HP transition rejected',()=>{

    for(const [before,after] of [
        [100,0],
        [100,100],
        [50,70],
        [101,70],
        [100,70.5],
        [100,-1]
    ]){

        const event=fixture('dealtDamage');

        event.beforeHP=before;
        event.afterHP=after;

        assert.equal(build(event),null);
    }
});

check('T15: No coverage promotion',()=>{

    const event=fixture();

    event.candidateCoverageConfirmed=true;
    event.context.candidateCoverageConfirmed=true;

    assert.equal(
        build(event).options.candidateCoverageConfirmed,
        false
    );
});

check('T16: No continuity promotion',()=>{

    const event=fixture();

    event.context.historical.itemContinuityConfirmed=true;
    event.context.historical.abilityContinuityConfirmed=true;

    const r=build(event);

    assert.equal(
        r.options.itemContinuityConfirmed,
        false
    );

    assert.equal(
        r.options.abilityContinuityConfirmed,
        false
    );
});

check('T17: Complete context remains unconfirmed',()=>{

    const event=fixture();

    event.completeContext=true;

    const r=build(event);

    assert.equal(r.options.completeContext,false);
    assert.equal(r.diagnosticOnly,true);
});

check('T18: Input object not mutated',()=>{

    const event=fixture();
    const before=structuredClone(event);

    build(event);

    assert.deepEqual(event,before);
});

check('T19: Output isolated from input',()=>{

    const event=fixture();
    const r=build(event);

    r.options.snapshot.item='Choice Scarf';
    r.options.own.species='Metagross';

    assert.equal(
        event.context.historical.snapshot.item,
        'Life Orb'
    );

    assert.equal(
        event.context.own.species,
        'Snorlax'
    );
});

check('T20: Deterministic input generation',()=>{

    const event=fixture();

    assert.deepEqual(
        build(event),
        build(event)
    );
});

check('T21: Missing event fields rejected',()=>{

    assert.equal(build(null),null);
    assert.equal(build({}),null);

    for(const field of [
        'id','move','context'
    ]){

        const event=fixture();

        delete event[field];

        assert.equal(build(event),null);
    }
});

check('T22: Actual belief defers received damage',()=>{

    const b=new EnemyBelief();

    b.update('enemy',{
        species:'Infernape',
        level:50,
        hp:{percent:100},
        item:'Life Orb',
        ability:'Blaze',
        status:'',
        boosts:{},
        moves:[]
    });

    const before=b.get('enemy').builds;
    const input=build(fixture());

    assert.equal(
        b.addEvidence(
            'enemy',
            input.type,
            input.options,
            input.eventId
        ),
        true
    );

    const r=b.get('enemy');

    assert.equal(r.deferredCount,1);
    assert.equal(r.contradictions,0);
    assert.equal(r.historicalReplayBudget.used,0);

    assert.deepEqual(r.builds,before);
});

check('T23: Actual belief defers dealt damage',()=>{

    const b=new EnemyBelief();

    b.update('enemy',{
        species:'Infernape',
        level:50,
        hp:{percent:100},
        item:'Life Orb',
        ability:'Blaze',
        status:'',
        boosts:{},
        moves:[]
    });

    const before=b.get('enemy').builds;
    const input=build(fixture('dealtDamage'));

    assert.equal(
        b.addEvidence(
            'enemy',
            input.type,
            input.options,
            input.eventId
        ),
        true
    );

    const r=b.get('enemy');

    assert.equal(r.deferredCount,1);
    assert.equal(r.contradictions,0);
    assert.equal(r.historicalReplayBudget.used,0);

    assert.deepEqual(r.builds,before);
});

check('T24: Default live inference unchanged',()=>{

    const {
        LiveEnemyInference
    }=require('../src/live_enemy_inference');

    const live=new LiveEnemyInference('p1');

    assert.equal(
        live.context.historicalTracking,
        false
    );

    assert.equal(
        live.belief.constructor,
        EnemyBelief
    );

    assert.equal(
        live.orderMechanics,
        'gen4-observed'
    );
});

assert.equal(checks,24);

console.log(
    'Live historical input checks:',
    checks+'/24 PASS'
);

console.log('LIVE HISTORICAL INPUT: PASS');
