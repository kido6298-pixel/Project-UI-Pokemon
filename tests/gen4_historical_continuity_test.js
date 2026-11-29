'use strict';

const assert=require('node:assert/strict');

const {
    HistoricalStateTimeline,
    resolveHistoricalDamageContext
}=require('../src/gen4_historical_damage_context');

let checks=0;

function check(name,fn){
    fn();
    checks++;
    console.log(name+': PASS');
}

function timeline(states){
    const history=new HistoricalStateTimeline();

    states.forEach((state,index)=>{
        history.append({
            sequence:index+1,
            turn:index+1,
            source:'synthetic-continuity-test',
            observed:{
                hp:100,
                status:'',
                boosts:{},
                item:null,
                ability:null,
                ...state
            }
        });
    });

    return history;
}

function resolve(history,patch={}){
    return history.resolveContinuity({
        fromSequence:1,
        toSequence:history.snapshot().length,
        itemCoverageConfirmed:true,
        abilityCoverageConfirmed:true,
        ...patch
    });
}

check('C1: Unconfirmed coverage',()=>{
    const history=timeline([{},{}]);

    const result=resolve(history,{
        itemCoverageConfirmed:false,
        abilityCoverageConfirmed:false
    });

    assert.equal(
        result.itemContinuityConfirmed,false
    );

    assert.equal(
        result.abilityContinuityConfirmed,false
    );
});

check('C2: Stable known state',()=>{
    const history=timeline([
        {item:'Leftovers',ability:'Levitate'},
        {item:'Leftovers',ability:'Levitate'}
    ]);

    const result=resolve(history);

    assert.equal(
        result.itemContinuityConfirmed,true
    );

    assert.equal(
        result.abilityContinuityConfirmed,true
    );
});

check('C3: Stable unknown state with coverage',()=>{
    const history=timeline([{},{}]);

    const result=resolve(history);

    assert.equal(
        result.itemContinuityConfirmed,true
    );

    assert.equal(
        result.abilityContinuityConfirmed,true
    );
});

check('C4: Item consumption',()=>{
    const history=timeline([
        {item:'Sitrus Berry',ability:'Levitate'},
        {item:'',ability:'Levitate'}
    ]);

    const result=resolve(history);

    assert.equal(
        result.itemContinuityConfirmed,false
    );

    assert.equal(
        result.abilityContinuityConfirmed,true
    );

    assert.equal(
        result.item.changes[0].kind,
        'observed-change'
    );
});

check('C5: Ability change',()=>{
    const history=timeline([
        {item:'Leftovers',ability:'Levitate'},
        {item:'Leftovers',ability:'Heatproof'}
    ]);

    const result=resolve(history);

    assert.equal(
        result.itemContinuityConfirmed,true
    );

    assert.equal(
        result.abilityContinuityConfirmed,false
    );
});

check('C6: Item reveal remains conservative',()=>{
    const history=timeline([
        {item:null},
        {item:'Life Orb'}
    ]);

    const result=resolve(history);

    assert.equal(
        result.itemContinuityConfirmed,false
    );

    assert.equal(
        result.item.changes[0].kind,
        'revealed'
    );
});

check('C7: Known state becomes unknown',()=>{
    const history=timeline([
        {item:'Life Orb'},
        {item:null}
    ]);

    const result=resolve(history);

    assert.equal(
        result.itemContinuityConfirmed,false
    );

    assert.equal(
        result.item.changes[0].kind,
        'unknown'
    );
});

check('C8: Changed and restored item',()=>{
    const history=timeline([
        {item:'Leftovers'},
        {item:'Choice Scarf'},
        {item:'Leftovers'}
    ]);

    const result=resolve(history);

    assert.equal(
        result.itemContinuityConfirmed,false
    );

    assert.equal(result.item.changes.length,2);
});

check('C9: Changed and restored ability',()=>{
    const history=timeline([
        {ability:'Levitate'},
        {ability:'Heatproof'},
        {ability:'Levitate'}
    ]);

    const result=resolve(history);

    assert.equal(
        result.abilityContinuityConfirmed,false
    );

    assert.equal(
        result.ability.changes.length,2
    );
});

check('C10: Missing endpoint',()=>{
    const history=timeline([{},{}]);

    const result=resolve(history,{
        toSequence:3
    });

    assert.equal(
        result.itemContinuityConfirmed,false
    );

    assert.equal(
        result.abilityContinuityConfirmed,false
    );

    assert.ok(
        result.item.reasons.includes(
            'observation-endpoint-missing'
        )
    );
});

check('C11: Independent coverage',()=>{
    const history=timeline([{},{}]);

    const result=resolve(history,{
        itemCoverageConfirmed:false
    });

    assert.equal(
        result.itemContinuityConfirmed,false
    );

    assert.equal(
        result.abilityContinuityConfirmed,true
    );
});

check('C12: Historical interval isolation',()=>{
    const history=timeline([
        {item:'Leftovers'},
        {item:'Choice Scarf'},
        {item:'Choice Scarf'}
    ]);

    const result=resolve(history,{
        fromSequence:2,
        toSequence:3
    });

    assert.equal(
        result.itemContinuityConfirmed,true
    );

    assert.equal(result.item.changes.length,0);
});

check('C13: Invalid arguments rejected',()=>{
    const history=timeline([{},{}]);

    assert.throws(()=>resolve(history,{
        fromSequence:0
    }),RangeError);

    assert.throws(()=>resolve(history,{
        fromSequence:2,
        toSequence:1
    }),RangeError);

    assert.throws(()=>resolve(history,{
        itemCoverageConfirmed:'true'
    }),TypeError);
});

check('C14: Returned data isolated',()=>{
    const history=timeline([
        {item:'Leftovers'},
        {item:'Life Orb'}
    ]);

    const before=history.snapshot();

    const result=resolve(history);

    result.item.changes[0].after='Modified';

    assert.deepEqual(
        history.snapshot(),
        before
    );
});

const build={
    maxHP:150,
    config:{
        species:'Infernape',
        level:50,
        item:'Life Orb',
        ability:'Blaze',
        status:'',
        boosts:{},
        curHP:150
    }
};

check('C15: Unknown history without proof defers',()=>{
    const history=timeline([{},{}]);

    const result=resolve(history,{
        itemCoverageConfirmed:false,
        abilityCoverageConfirmed:false
    });

    const context=resolveHistoricalDamageContext({
        build,
        snapshot:history.at(1).snapshot,
        itemContinuityConfirmed:
            result.itemContinuityConfirmed,
        abilityContinuityConfirmed:
            result.abilityContinuityConfirmed
    });

    assert.equal(context.ready,false);

    assert.ok(context.reasons.includes(
        'historical-item-unknown'
    ));

    assert.ok(context.reasons.includes(
        'historical-ability-unknown'
    ));
});

check('C16: Confirmed continuity resolves candidates',()=>{
    const history=timeline([{},{}]);

    const result=resolve(history);

    const context=resolveHistoricalDamageContext({
        build,
        snapshot:history.at(1).snapshot,
        itemContinuityConfirmed:
            result.itemContinuityConfirmed,
        abilityContinuityConfirmed:
            result.abilityContinuityConfirmed
    });

    assert.equal(context.ready,true);

    for(const config of context.configs){
        assert.equal(config.item,'Life Orb');
        assert.equal(config.ability,'Blaze');
    }
});

check('C17: Known history overrides current state',()=>{
    const history=timeline([
        {item:'',ability:'Blaze'},
        {item:'Life Orb',ability:'Blaze'}
    ]);

    const result=resolve(history);

    assert.equal(
        result.itemContinuityConfirmed,false
    );

    const context=resolveHistoricalDamageContext({
        build,
        snapshot:history.at(1).snapshot,
        itemContinuityConfirmed:
            result.itemContinuityConfirmed,
        abilityContinuityConfirmed:
            result.abilityContinuityConfirmed
    });

    assert.equal(context.ready,true);

    for(const config of context.configs){
        assert.equal(config.item,'');
    }

    assert.equal(build.config.item,'Life Orb');
});

console.log('\nContinuity checks:',checks);

assert.equal(checks,17);

console.log(
    'BI-006E-7E-2-B CONTINUITY REGRESSION: PASS'
);
