'use strict';

const assert=require('node:assert/strict');
const {BattleState}=require('../src/battle_state');
const {BattleEvidence}=require('../src/battle_evidence');

const own='p1a: Garchomp';
const enemy='p2a: Zapdos';

const initial=[
    '|switch|'+own+'|Garchomp, L50|184/184',
    '|switch|'+enemy+'|Zapdos, L50|100/100',
    '|turn|1'
];

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function createState(){
    const state=new BattleState('p1');

    for(const line of initial){
        state.observe(line);
    }

    return state;
}

function getEnemy(state){
    return state.getPokemon(enemy);
}

check('Unknown item',()=>{
    const state=createState();
    assert.equal(getEnemy(state).item,null);
});

check('Known item',()=>{
    const state=createState();

    state.observe('|-item|'+enemy+'|Choice Scarf');

    assert.equal(
        getEnemy(state).item,
        'Choice Scarf'
    );
});

check('Known item removal',()=>{
    const state=createState();

    state.observe('|-item|'+enemy+'|Custap Berry');
    state.observe('|-enditem|'+enemy+'|Custap Berry|[eat]');

    assert.equal(getEnemy(state).item,'');
});

check('Item removal and replacement',()=>{
    const state=createState();

    state.observe('|-enditem|'+enemy+'|Leftovers');
    state.observe('|-item|'+enemy+'|Choice Scarf');

    assert.equal(
        getEnemy(state).item,
        'Choice Scarf'
    );
});

for(const [label,id] of [
    ['move: Embargo','embargo'],
    ['move: Gastro Acid','gastroacid'],
    ['ability: Slow Start','slowstart'],
    ['ability: Unburden','unburden']
]){
    check(id+' observed lifecycle',()=>{
        const state=createState();

        assert.equal(
            getEnemy(state).volatileEffects[id],
            undefined
        );

        state.observe('|-start|'+enemy+'|'+label);

        assert.deepEqual(
            getEnemy(state).volatileEffects[id],
            {active:true,observedTurn:1}
        );

        state.observe('|turn|2');

        assert.equal(
            getEnemy(state).volatileEffects[id].active,
            true
        );

        state.observe('|-end|'+enemy+'|'+label);

        assert.deepEqual(
            getEnemy(state).volatileEffects[id],
            {active:false,observedTurn:2}
        );
    });
}

check('Switch clears temporary effects',()=>{
    const state=createState();

    state.observe('|-start|'+enemy+'|move: Embargo');
    state.observe('|-start|'+enemy+'|move: Gastro Acid');

    state.observe(
        '|switch|p2a: Bronzong|Bronzong, L50|100/100'
    );

    assert.deepEqual(
        getEnemy(state).volatileEffects,
        {}
    );

    state.observe(
        '|switch|'+enemy+'|Zapdos, L50|100/100'
    );

    assert.deepEqual(
        getEnemy(state).volatileEffects,
        {}
    );
});

check('Drag clears temporary effects',()=>{
    const state=createState();

    state.observe('|-start|'+enemy+'|move: Embargo');
    state.observe(
        '|drag|p2a: Bronzong|Bronzong, L50|100/100'
    );

    assert.deepEqual(
        getEnemy(state).volatileEffects,
        {}
    );
});

check('Faint clears temporary effects',()=>{
    const state=createState();

    state.observe('|-start|'+enemy+'|move: Embargo');
    state.observe('|faint|'+enemy);

    assert.deepEqual(
        getEnemy(state).volatileEffects,
        {}
    );
});

check('Unrelated volatile is not interpreted',()=>{
    const state=createState();

    state.observe('|-start|'+enemy+'|confusion');

    assert.deepEqual(
        getEnemy(state).volatileEffects,
        {}
    );
});

check('Gastro Acid preserves known ability',()=>{
    const state=createState();

    state.observe('|-ability|'+enemy+'|Pressure');
    state.observe('|-start|'+enemy+'|move: Gastro Acid');

    assert.equal(getEnemy(state).ability,'Pressure');

    assert.equal(
        getEnemy(state).volatileEffects.gastroacid.active,
        true
    );
});

check('Snapshot isolation',()=>{
    const state=createState();

    state.observe('|-start|'+enemy+'|move: Embargo');

    const snapshot=state.snapshot();

    state.observe('|-end|'+enemy+'|move: Embargo');

    assert.equal(
        snapshot.pokemon.p2.Zapdos
            .volatileEffects.embargo.active,
        true
    );
});

function orderEvents(extra=[]){
    const observer=new BattleEvidence('p1');

    for(const line of [
        ...initial,
        '|move|'+own+'|Earthquake|'+enemy,
        ...extra,
        '|move|'+enemy+'|Thunderbolt|'+own,
        '|turn|2'
    ]){
        observer.observe(line);
    }

    return observer.drain().filter(
        event=>event.type==='order'
    );
}

check('Normal order remains available',()=>{
    assert.equal(orderEvents().length,1);
});

for(const line of [
    '|-start|'+enemy+'|move: Embargo',
    '|-end|'+enemy+'|move: Embargo',
    '|-start|'+enemy+'|move: Gastro Acid',
    '|-end|'+enemy+'|move: Gastro Acid',
    '|-start|'+enemy+'|ability: Slow Start',
    '|-start|'+enemy+'|ability: Unburden',
    '|-sidestart|p2: Enemy|move: Tailwind',
    '|-sideend|p2: Enemy|move: Tailwind',
    '|-endability|'+enemy+'|Pressure',
    '|-activate|'+enemy+'|item: Quick Claw',
    '|-activate|'+enemy+'|item: Custap Berry'
]){
    check('Unsafe order '+line,()=>{
        assert.equal(orderEvents([line]).length,0);
    });
}

console.log('Observed effect scenarios:',count);
console.log('GEN4 OBSERVED EFFECTS: PASS');
