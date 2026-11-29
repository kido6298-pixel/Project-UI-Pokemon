'use strict';

const assert=require('node:assert/strict');

const {
    LiveEnemyInference
}=require('../src/live_enemy_inference');

const {
    isSimpleAttack
}=require('../src/move_candidates');

const {Dex}=require('pokemon-showdown');
const dex=Dex.mod('gen4');

const key='p2a: Bronzong';

let checks=0;

function check(name,fn){
    fn();
    checks++;
    console.log(name+': PASS');
}

function observation(){

    return {
        species:'Bronzong',
        level:50,
        hp:{percent:100},
        item:'Leftovers',
        ability:'Levitate',
        status:'',
        boosts:{},
        moves:['Earthquake']
    };
}

function fixture(id='dealt-1'){

    return {
        type:'dealtDamage',
        id,
        move:'Flamethrower',
        damage:30,
        maxHP:100,
        beforeHP:100,
        afterHP:70,

        context:{
            enemyIdent:key,
            ownIdent:'p1a: Infernape',

            own:{
                species:'Infernape',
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
                    item:'Leftovers',
                    abilityKnown:true,
                    ability:'Levitate',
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

function result(live){
    return live.belief.get(key);
}

function evidence(live){
    return live.belief.records.get(key).evidence;
}

function initialize(live){
    live.belief.update(key,observation());
    live.keys.add(key);
}

function receivedFixture(id='received-1'){

    const event=fixture(id);

    event.type='damage';
    event.move='Earthquake';
    event.damage=50;

    return event;
}

check('E1: Default dealt damage route preserved',()=>{

    const live=new LiveEnemyInference('p1');

    let historicalCalls=0;
    let legacyCalls=0;

    live.processHistoricalDealtDamage=()=>{
        historicalCalls++;
    };

    live.belief.addEvidence=(
        key,type,options,eventId
    )=>{

        legacyCalls++;

        assert.equal(type,'dealtDamage');

        assert.notEqual(
            options.mechanics,
            'gen4-historical'
        );

        return false;
    };

    live.process(fixture());

    assert.equal(historicalCalls,0);
    assert.equal(legacyCalls,1);
});

check('E2: Opt-in dealt damage stored',()=>{

    const live=enabled();

    live.process(fixture());

    const r=result(live);

    assert.equal(r.evidenceCount,1);
    assert.equal(r.deferredCount,1);
    assert.equal(r.contradictions,0);

    assert.equal(
        evidence(live)[0].type,
        'dealtDamage'
    );

    assert.equal(
        evidence(live)[0].options.mechanics,
        'gen4-historical'
    );
});

check('E3: HP transition preserved',()=>{

    const live=enabled();

    live.process(fixture());

    const options=evidence(live)[0].options;

    assert.equal(options.before,100);
    assert.equal(options.after,70);
    assert.equal(options.ownMove,'Flamethrower');
    assert.equal(options.hpMode,'percent-ceil');
});

check('E4: Own move not added to enemy moves',()=>{

    const live=enabled();

    live.process(fixture());

    assert.deepEqual(
        result(live).observed.moves,
        ['Earthquake']
    );
});

check('E5: Deferred evidence not accepted',()=>{

    const live=enabled();

    live.process(fixture());

    assert.equal(live.stats.dealtDamageAccepted,0);
    assert.equal(live.stats.historicalDealtDamageStored,1);
    assert.equal(live.stats.historicalDealtDamageDeferred,1);
    assert.equal(live.stats.historicalDamageStored,0);
});

check('E6: Probability distribution preserved',()=>{

    const live=enabled();

    initialize(live);

    const before=result(live).builds;

    live.process(fixture());

    assert.deepEqual(
        result(live).builds,
        before
    );
});

check('E7: No historical calculations',()=>{

    const live=enabled();

    live.process(fixture());

    assert.equal(
        result(live).historicalReplayBudget.used,
        0
    );
});

check('E8: Coverage and continuity remain unconfirmed',()=>{

    const live=enabled();

    live.process(fixture());

    const options=evidence(live)[0].options;

    for(const flag of [
        'candidateCoverageConfirmed',
        'completeContext',
        'itemContinuityConfirmed',
        'abilityContinuityConfirmed'
    ]){
        assert.equal(options[flag],false);
    }
});

check('E9: Missing history does not fall back',()=>{

    const live=enabled();
    const event=fixture();

    delete event.context.historical;

    live.process(event);

    assert.equal(result(live),null);
    assert.equal(live.stats.dealtDamageAccepted,0);
    assert.equal(live.stats.historicalDealtDamageSkipped,1);
});

check('E10: Non-percent HP scale rejected',()=>{

    const live=enabled();
    const event=fixture();

    event.maxHP=180;

    live.process(event);

    assert.equal(result(live),null);
    assert.equal(live.stats.historicalDealtDamageSkipped,1);
});

check('E11: Knockout observation rejected',()=>{

    const live=enabled();
    const event=fixture();

    event.afterHP=0;

    live.process(event);

    assert.equal(result(live),null);
    assert.equal(live.stats.historicalDealtDamageSkipped,1);
});

check('E12: Invalid HP transitions rejected',()=>{

    for(const [before,after] of [
        [100,100],
        [50,70],
        [101,70],
        [100,70.5],
        [100,-1]
    ]){

        const live=enabled();
        const event=fixture();

        event.beforeHP=before;
        event.afterHP=after;

        live.process(event);

        assert.equal(result(live),null);

        assert.equal(
            live.stats.historicalDealtDamageSkipped,
            1
        );
    }
});

check('E13: Unsupported status move rejected',()=>{

    const live=enabled();
    const event=fixture();

    event.move='Protect';

    live.process(event);

    assert.equal(result(live),null);
    assert.equal(live.stats.historicalDealtDamageSkipped,1);
});

check('E14: Duplicate dealt evidence rejected',()=>{

    const live=enabled();

    live.process(fixture());

    const before=result(live);

    live.process(fixture());

    assert.deepEqual(result(live),before);
    assert.equal(live.stats.duplicates,1);
    assert.equal(live.stats.historicalDealtDamageStored,1);
});

check('E15: Received and dealt evidence coexist',()=>{

    const live=enabled();

    live.process(receivedFixture());

    assert.equal(result(live).evidenceCount,1);
    assert.equal(live.stats.historicalDamageStored,1);

    live.process(fixture());

    const r=result(live);

    assert.equal(r.evidenceCount,2);
    assert.equal(r.deferredCount,2);
    assert.equal(r.contradictions,0);

    assert.deepEqual(
        evidence(live).map(e=>e.type),
        ['damage','dealtDamage']
    );

    assert.equal(live.stats.historicalDamageStored,1);
    assert.equal(live.stats.historicalDealtDamageStored,1);
});

check('E16: Duplicate identity includes evidence type',()=>{

    const live=enabled();

    live.process(receivedFixture('same-id'));
    live.process(fixture('same-id'));

    assert.equal(result(live).evidenceCount,2);

    live.process(receivedFixture('same-id'));
    live.process(fixture('same-id'));

    assert.equal(result(live).evidenceCount,2);
    assert.equal(live.stats.duplicates,2);
});

check('E17: Current state not overwritten',()=>{

    const live=enabled();

    live.belief.update(key,{
        ...observation(),
        item:'',
        hp:{percent:40}
    });

    const before=result(live);

    live.process(fixture());

    const after=result(live);

    assert.deepEqual(after.observed,before.observed);
    assert.deepEqual(after.builds,before.builds);
});

check('E18: Historical snapshot remains isolated',()=>{

    const live=enabled();
    const event=fixture();

    live.process(event);

    event.context.historical.snapshot.item='Life Orb';

    assert.equal(
        evidence(live)[0].options.snapshot.item,
        'Leftovers'
    );
});

check('E19: Event object not mutated',()=>{

    const live=enabled();
    const event=fixture();
    const before=structuredClone(event);

    live.process(event);

    assert.deepEqual(event,before);
});

check('E20: Shared replay budget preserved',()=>{

    const live=enabled({
        maxHistoricalReplayEvaluations:5
    });

    live.process(receivedFixture());
    live.process(fixture());

    const budget=result(live).historicalReplayBudget;

    assert.equal(budget.limit,5);
    assert.equal(budget.used,0);
    assert.equal(budget.remaining,5);
});

check('E21: No legacy double evaluation',()=>{

    const live=enabled();

    const original=
        live.belief.addEvidence.bind(live.belief);

    let calls=0;

    live.belief.addEvidence=(
        key,type,options,eventId
    )=>{

        calls++;

        assert.equal(type,'dealtDamage');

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

check('E22: Independent live instances',()=>{

    const a=enabled();
    const b=enabled();

    a.process(fixture());

    assert.equal(result(b),null);

    b.process(fixture());

    assert.deepEqual(result(a),result(b));
});

check('E23: Snapshot exposes both evidence types',()=>{

    const live=enabled();

    live.process(receivedFixture());
    live.process(fixture());

    const snapshot=live.snapshot();

    assert.equal(snapshot.length,1);
    assert.equal(snapshot[0].key,key);
    assert.equal(snapshot[0].evidenceCount,2);
    assert.equal(snapshot[0].deferredCount,2);
});

check('E24: Direct route respects opt-in',()=>{

    const live=new LiveEnemyInference('p1');

    live.processHistoricalDealtDamage(
        fixture(),
        dex.moves.get('Flamethrower')
    );

    assert.equal(result(live),null);
    assert.equal(live.stats.historicalDealtDamageStored,0);
});

check('E25: Mismatched evidence type rejected',()=>{

    const live=enabled();

    live.processHistoricalDealtDamage(
        receivedFixture(),
        dex.moves.get('Earthquake')
    );

    assert.equal(result(live),null);
    assert.equal(live.stats.historicalDealtDamageStored,0);
});

check('E26: Received route remains operational',()=>{

    const live=enabled();

    live.process(receivedFixture());

    assert.equal(result(live).evidenceCount,1);
    assert.equal(result(live).deferredCount,1);
    assert.equal(live.stats.historicalDamageStored,1);
    assert.equal(live.stats.historicalDealtDamageStored,0);
});

check('E27: Fixture move eligibility verified',()=>{

    assert.equal(
        isSimpleAttack(dex.moves.get('Earthquake')),
        true
    );

    assert.equal(
        isSimpleAttack(dex.moves.get('Flamethrower')),
        true
    );

    assert.equal(
        isSimpleAttack(dex.moves.get('Gyro Ball')),
        false
    );
});

check('E28: Variable-power received move rejected',()=>{

    const live=enabled();
    const event=receivedFixture();

    event.move='Gyro Ball';

    live.process(event);

    assert.equal(result(live),null);
    assert.equal(live.stats.historicalDamageSkipped,1);
    assert.equal(live.stats.historicalDamageStored,0);
});

check('E29: Variable-power dealt move rejected',()=>{

    const live=enabled();
    const event=fixture();

    event.move='Gyro Ball';

    live.process(event);

    assert.equal(result(live),null);
    assert.equal(live.stats.historicalDealtDamageSkipped,1);
    assert.equal(live.stats.historicalDealtDamageStored,0);
});

check('E30: Unsupported move does not contaminate belief',()=>{

    const live=enabled();

    live.process(fixture());

    const before=result(live);
    const event=receivedFixture();

    event.move='Gyro Ball';

    live.process(event);

    assert.deepEqual(result(live),before);
    assert.equal(live.stats.historicalDamageSkipped,1);
});

check('E31: Reverse evidence order supported',()=>{

    const live=enabled();

    live.process(fixture());
    live.process(receivedFixture());

    const r=result(live);

    assert.equal(r.evidenceCount,2);
    assert.equal(r.deferredCount,2);
    assert.equal(r.contradictions,0);

    assert.deepEqual(
        evidence(live).map(e=>e.type),
        ['dealtDamage','damage']
    );

    assert.equal(r.historicalReplayBudget.used,0);
});

check('E32: Mixed evidence preserves prior probabilities',()=>{

    const live=enabled();

    initialize(live);

    const before=result(live).builds;

    for(let i=0;i<5;i++){

        live.process(receivedFixture('received-'+i));
        live.process(fixture('dealt-'+i));
    }

    const r=result(live);

    assert.equal(r.evidenceCount,10);
    assert.equal(r.deferredCount,10);
    assert.equal(r.contradictions,0);
    assert.equal(r.historicalReplayBudget.used,0);

    assert.deepEqual(r.builds,before);

    assert.equal(live.stats.damageAccepted,0);
    assert.equal(live.stats.dealtDamageAccepted,0);
});

assert.equal(checks,32);

console.log(
    'Historical dealt damage checks:',
    checks+'/32 PASS'
);

console.log('HISTORICAL DEALT DAMAGE: PASS');
