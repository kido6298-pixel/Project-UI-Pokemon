'use strict';

const assert=require('node:assert/strict');
const {BattleState}=require('../src/battle_state');
const {BattleEvidence}=require('../src/battle_evidence');

const own='p1a: Snorlax';
const enemy='p2a: Snorlax';

function createState(){
    const state=new BattleState('p1');

    for(const line of [
        '|switch|'+own+'|Snorlax, L50, M|235/235',
        '|switch|'+enemy+'|Snorlax, L50, F|100/100',
        '|turn|1'
    ]){
        state.observe(line);
    }

    return state;
}

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

check('Actual Embargo log',()=>{
    const state=createState();

    state.observe('|-start|'+enemy+'|Embargo');

    assert.equal(
        state.getPokemon(enemy)
            .volatileEffects.embargo.active,
        true
    );

    state.observe('|turn|5');
    state.observe('|-end|'+enemy+'|Embargo');

    assert.equal(
        state.getPokemon(enemy)
            .volatileEffects.embargo.active,
        false
    );
});

check('Actual Gastro Acid log',()=>{
    const state=createState();

    state.observe('|-ability|'+enemy+'|Klutz');
    state.observe('|-endability|'+enemy);

    const p=state.getPokemon(enemy);

    assert.equal(p.ability,'Klutz');

    assert.deepEqual(
        p.volatileEffects.gastroacid,
        {active:true,observedTurn:1}
    );
});

check('Named endability is not Gastro Acid',()=>{
    const state=createState();

    state.observe('|-endability|'+enemy+'|Pressure');

    assert.equal(
        state.getPokemon(enemy)
            .volatileEffects.gastroacid,
        undefined
    );
});

check('Slow Start suppressed',()=>{
    const state=createState();

    state.observe(
        '|-start|'+enemy+'|ability: Slow Start'
    );

    state.observe('|-endability|'+enemy);

    state.observe(
        '|-end|'+enemy+'|Slow Start|[silent]'
    );

    const effects=state.getPokemon(enemy).volatileEffects;

    assert.equal(effects.gastroacid.active,true);
    assert.equal(effects.slowstart.active,false);
});

check('Unburden item loss evidence',()=>{
    const state=createState();

    state.observe(
        '|-enditem|'+enemy+'|Sitrus Berry|[eat]'
    );

    const p=state.getPokemon(enemy);

    assert.equal(p.item,'');

    assert.deepEqual(p.lastItemLoss,{
        item:'Sitrus Berry',
        observedTurn:1
    });

    assert.equal(
        p.volatileEffects.unburden,
        undefined
    );

    state.observe('|turn|2');

    assert.equal(
        state.getPokemon(enemy)
            .lastItemLoss.observedTurn,
        1
    );
});

check('Actual Custap activation sequence',()=>{
    const state=createState();

    state.observe(
        '|-enditem|'+enemy+'|Custap Berry|[eat]'
    );

    state.observe(
        '|-activate|'+enemy+
        '|item: Custap Berry|[consumed]'
    );

    const p=state.getPokemon(enemy);

    assert.equal(p.item,'');

    assert.deepEqual(p.lastItemLoss,{
        item:'Custap Berry',
        observedTurn:1
    });

    assert.deepEqual(p.lastOrderActivation,{
        item:'Custap Berry',
        observedTurn:1
    });
});

check('Actual Quick Claw activation',()=>{
    const state=createState();

    state.observe('|turn|2');

    state.observe(
        '|-activate|'+enemy+'|item: Quick Claw'
    );

    assert.deepEqual(
        state.getPokemon(enemy).lastOrderActivation,
        {item:'Quick Claw',observedTurn:2}
    );

    state.observe('|turn|3');

    assert.equal(
        state.getPokemon(enemy)
            .lastOrderActivation.observedTurn,
        2
    );
});

check('Unrelated activation',()=>{
    const state=createState();

    state.observe(
        '|-activate|'+enemy+'|ability: Static'
    );

    assert.equal(
        state.getPokemon(enemy).lastOrderActivation,
        null
    );
});

check('Switch resets activation history',()=>{
    const state=createState();

    state.observe(
        '|-enditem|'+enemy+'|Custap Berry|[eat]'
    );

    state.observe(
        '|-activate|'+enemy+'|item: Custap Berry'
    );

    state.observe(
        '|switch|p2a: Bronzong|Bronzong, L50|100/100'
    );

    state.observe(
        '|switch|'+enemy+'|Snorlax, L50|100/100'
    );

    const p=state.getPokemon(enemy);

    assert.equal(p.lastItemLoss,null);
    assert.equal(p.lastOrderActivation,null);
    assert.equal(p.item,'');
});

check('Snapshot preserves activation history',()=>{
    const state=createState();

    state.observe(
        '|-activate|'+enemy+'|item: Quick Claw'
    );

    const snapshot=state.snapshot();

    state.observe('|turn|2');

    state.observe(
        '|-activate|'+enemy+'|item: Quick Claw'
    );

    assert.equal(
        snapshot.pokemon.p2.Snorlax
            .lastOrderActivation.observedTurn,
        1
    );
});

for(const [name,lines] of [
    ['Gastro Acid',[
        '|-endability|'+enemy
    ]],
    ['Quick Claw',[
        '|-activate|'+enemy+'|item: Quick Claw'
    ]],
    ['Custap Berry',[
        '|-enditem|'+enemy+'|Custap Berry|[eat]',
        '|-activate|'+enemy+'|item: Custap Berry|[consumed]'
    ]]
]){
    check(name+' unsafe order protection',()=>{
        const observer=new BattleEvidence('p1');

        for(const line of [
            '|switch|'+own+'|Snorlax, L50|235/235',
            '|switch|'+enemy+'|Snorlax, L50|100/100',
            '|turn|1',
            ...lines,
            '|move|'+enemy+'|Tackle|'+own,
            '|move|'+own+'|Tackle|'+enemy,
            '|turn|2'
        ]){
            observer.observe(line);
        }

        assert.equal(
            observer.drain().filter(
                event=>event.type==='order'
            ).length,
            0
        );
    });
}

console.log('Actual log scenarios:',count);
console.log('GEN4 OBSERVED LOG: PASS');
