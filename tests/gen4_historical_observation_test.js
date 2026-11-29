'use strict';

const assert=require('node:assert/strict');

const {
    EvidenceContext
}=require('../src/evidence_context');

let checks=0;

function check(name,fn){
    fn();
    checks++;
    console.log(name+': PASS');
}

function fixture(enabled=true){
    const context=new EvidenceContext('p1',{
        historicalTracking:enabled
    });

    context.observe(
        '|switch|p1a: Snorlax|Snorlax, L50|200/200'
    );

    context.observe(
        '|switch|p2a: Infernape|Infernape, L50|100/100'
    );

    context.observe('|turn|1');

    context.getOwnConfig=()=>({
        species:'Snorlax',
        level:50,
        item:'',
        ability:'Immunity',
        curHP:200
    });

    return context;
}

const enemy='p2a: Infernape';

function history(context,ident=enemy){
    return context.getHistoricalTimeline(ident);
}

function last(context,ident=enemy){
    return history(context,ident).at(-1);
}

check('O1: Default disabled',()=>{
    const context=new EvidenceContext('p1');

    context.observe(
        '|switch|p2a: Infernape|Infernape, L50|100/100'
    );

    assert.deepEqual(history(context),[]);
    assert.equal(context.observationSequence,0);
});

check('O2: Explicit tracking enabled',()=>{
    const context=fixture();
    assert.ok(history(context).length>0);
});

check('O3: Initial unknown item and ability',()=>{
    const context=fixture();
    const snapshot=last(context).snapshot;

    assert.equal(snapshot.itemKnown,false);
    assert.equal(snapshot.abilityKnown,false);
    assert.equal(snapshot.item,null);
});

check('O4: Confirmed healthy status',()=>{
    const context=fixture();
    assert.equal(last(context).snapshot.status,'');
});

check('O5: Unknown status remains unknown',()=>{
    const context=new EvidenceContext('p1',{
        historicalTracking:true
    });

    context.observe(
        '|-ability|p2a: Infernape|Blaze'
    );

    assert.equal(last(context).snapshot.status,null);
});

check('O6: Item reveal',()=>{
    const context=fixture();

    context.observe(
        '|-item|p2a: Infernape|Life Orb'
    );

    const entry=last(context);

    assert.equal(entry.snapshot.itemKnown,true);
    assert.equal(entry.snapshot.item,'Life Orb');

    assert.ok(entry.changes.some(
        c=>c.field==='item'&&c.kind==='revealed'
    ));
});

check('O7: Item consumption',()=>{
    const context=fixture();

    context.observe(
        '|-item|p2a: Infernape|Sitrus Berry'
    );

    context.observe(
        '|-enditem|p2a: Infernape|Sitrus Berry'
    );

    const entry=last(context);

    assert.equal(entry.snapshot.itemKnown,true);
    assert.equal(entry.snapshot.item,'');

    assert.ok(entry.changes.some(
        c=>c.field==='item'&&
           c.kind==='observed-change'
    ));
});

check('O8: Ability transition',()=>{
    const context=fixture();

    context.observe(
        '|-ability|p2a: Infernape|Blaze'
    );

    context.observe(
        '|-ability|p2a: Infernape|Levitate'
    );

    const entry=last(context);

    assert.equal(entry.snapshot.ability,'Levitate');

    assert.ok(entry.changes.some(
        c=>c.field==='ability'&&
           c.kind==='observed-change'
    ));
});

check('O9: Status application and recovery',()=>{
    const context=fixture();

    context.observe(
        '|-status|p2a: Infernape|brn'
    );

    assert.equal(last(context).snapshot.status,'brn');

    context.observe(
        '|-curestatus|p2a: Infernape|brn'
    );

    assert.equal(last(context).snapshot.status,'');
});

check('O10: HP and boosts observation',()=>{
    const context=fixture();

    context.observe(
        '|-damage|p2a: Infernape|45/100'
    );

    context.observe(
        '|-boost|p2a: Infernape|spa|2'
    );

    const snapshot=last(context).snapshot;

    assert.equal(snapshot.hp.percent,45);
    assert.equal(snapshot.boosts.spa,2);
});

check('O11: Pre-move snapshot preserved',()=>{
    const context=fixture();

    context.observe(
        '|-item|p2a: Infernape|Life Orb'
    );

    context.observe(
        '|move|p2a: Infernape|Flamethrower|p1a: Snorlax'
    );

    const key=JSON.stringify([
        1,enemy,'Flamethrower'
    ]);

    const captured=context.contexts.get(key);

    assert.ok(captured?.historical);

    assert.equal(
        captured.historical.snapshot.hp.percent,100
    );

    context.observe(
        '|-damage|p2a: Infernape|80/100'
    );

    context.observe(
        '|-enditem|p2a: Infernape|Life Orb'
    );

    assert.equal(
        captured.historical.snapshot.hp.percent,100
    );

    assert.equal(
        captured.historical.snapshot.item,'Life Orb'
    );

    assert.equal(last(context).snapshot.item,'');

    assert.ok(
        captured.historical.sequence<
        last(context).sequence
    );
});

check('O12: Own attack pre-move snapshot',()=>{
    const context=fixture();

    context.observe(
        '|move|p1a: Snorlax|Body Slam|p2a: Infernape'
    );

    const key=JSON.stringify([
        1,'p1a: Snorlax','Body Slam'
    ]);

    const captured=context.contexts.get(key);

    assert.ok(captured?.historical);

    assert.equal(
        captured.historical.snapshot.hp.percent,100
    );
});

check('O13: Separate opponent histories',()=>{
    const context=fixture();

    context.observe(
        '|-item|p2a: Infernape|Life Orb'
    );

    context.observe(
        '|switch|p2a: Bronzong|Bronzong, L50|100/100'
    );

    context.observe(
        '|-item|p2a: Bronzong|Leftovers'
    );

    assert.equal(
        last(context,enemy).snapshot.item,'Life Orb'
    );

    assert.equal(
        last(context,'p2a: Bronzong').snapshot.item,
        'Leftovers'
    );
});

check('O14: Strict sequence ordering',()=>{
    const context=fixture();

    context.observe(
        '|switch|p2a: Bronzong|Bronzong, L50|100/100'
    );

    context.observe('|turn|2');

    const entries=[
        ...history(context),
        ...history(context,'p2a: Bronzong')
    ].sort((a,b)=>a.sequence-b.sequence);

    for(let i=1;i<entries.length;i++){
        assert.ok(
            entries[i].sequence>
            entries[i-1].sequence
        );
    }

    assert.equal(
        entries.length,
        context.observationSequence
    );
});

check('O15: Returned history is isolated',()=>{
    const context=fixture();
    const before=history(context);
    const copy=history(context);

    copy[0].snapshot.item='Modified';

    assert.deepEqual(history(context),before);
});

check('O16: Continuity remains unconfirmed',()=>{
    const context=fixture();
    const entries=history(context);

    const result=context.getHistoricalContinuity(
        enemy,{
            fromSequence:entries[0].sequence,
            toSequence:entries.at(-1).sequence
        }
    );

    assert.equal(
        result.itemContinuityConfirmed,false
    );

    assert.equal(
        result.abilityContinuityConfirmed,false
    );
});

check('O17: Legacy context remains unchanged',()=>{
    const context=fixture(false);

    context.observe(
        '|move|p2a: Infernape|Flamethrower|p1a: Snorlax'
    );

    const key=JSON.stringify([
        1,enemy,'Flamethrower'
    ]);

    const captured=context.contexts.get(key);

    assert.ok(captured);

    assert.equal(
        Object.hasOwn(captured,'historical'),false
    );

    assert.deepEqual(history(context),[]);
});

check('O18: Ability suppression snapshot',()=>{
    const context=fixture();

    context.observe(
        '|-start|p2a: Infernape|move: Gastro Acid'
    );

    assert.equal(
        last(context).snapshot
            .volatileEffects.gastroacid.active,true
    );

    context.observe(
        '|-end|p2a: Infernape|move: Gastro Acid'
    );

    assert.equal(
        last(context).snapshot
            .volatileEffects.gastroacid.active,false
    );
});

check('O19: Own and unknown identities excluded',()=>{
    const context=fixture();

    assert.deepEqual(
        history(context,'p1a: Snorlax'),[]
    );

    assert.deepEqual(
        history(context,'p2a: Unknown'),[]
    );

    assert.equal(
        context.getHistoricalContinuity(
            'p2a: Unknown',{
                fromSequence:1,
                toSequence:2
            }
        ),
        null
    );
});

check('O20: Invalid tracking flag rejected',()=>{
    assert.throws(
        ()=>new EvidenceContext('p1',{
            historicalTracking:'true'
        }),
        TypeError
    );
});

assert.equal(checks,20);

console.log('\nObservation checks:',checks);

console.log(
    'BI-006E-7E-2-C-R3 OBSERVATION REGRESSION: PASS'
);
