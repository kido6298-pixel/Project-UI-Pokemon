'use strict';

const assert=require('node:assert/strict');

const {
    EvidenceContext
}=require('../src/evidence_context');

const {
    LiveEnemyInference
}=require('../src/live_enemy_inference');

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

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function initialize(context){
    context.updateRequest(request);

    context.observe(
        '|switch|'+own+'|Garchomp, L50|184/184'
    );

    context.observe(
        '|switch|'+enemy+'|Zapdos, L50|100/100'
    );

    context.observe('|turn|1');
}

function create(){
    const live=new LiveEnemyInference('p1');
    initialize(live);
    return live;
}

check('Own observation captured before move',()=>{
    const c=new EvidenceContext('p1');

    initialize(c);

    c.observe(
        '|-start|'+own+'|move: Embargo'
    );

    c.observe(
        '|move|'+own+'|Dragon Claw|'+enemy
    );

    const snapshot=[...c.contexts.values()][0];

    assert.equal(
        snapshot.ownObserved.volatileEffects.embargo.active,
        true
    );

    c.observe(
        '|-end|'+own+'|move: Embargo'
    );

    assert.equal(
        snapshot.ownObserved.volatileEffects.embargo.active,
        true
    );

    assert.equal(
        c.state.getPokemon(own).volatileEffects.embargo.active,
        false
    );
});

check('Unknown historical item stays unknown',()=>{
    const c=new EvidenceContext('p1');

    initialize(c);

    c.observe(
        '|move|'+enemy+'|Thunderbolt|'+own
    );

    const snapshot=[...c.contexts.values()][0];

    c.observe(
        '|-item|'+enemy+'|Life Orb'
    );

    assert.equal(snapshot.enemy.item,null);

    assert.equal(
        c.state.getPokemon(enemy).item,
        'Life Orb'
    );
});

check('Known item cache updated',()=>{
    const live=create();

    live.observe(
        '|-item|'+enemy+'|Choice Scarf'
    );

    assert.equal(
        live.confirmedItems.get(enemy),
        'Choice Scarf'
    );
});

check('Removed item cache is empty',()=>{
    const live=create();

    live.observe(
        '|-item|'+enemy+'|Choice Scarf'
    );

    live.observe(
        '|-enditem|'+enemy+'|Choice Scarf'
    );

    assert.equal(
        live.confirmedItems.get(enemy),''
    );

    assert.equal(
        live.context.state.getPokemon(enemy).item,''
    );
});

check('Replacement item updates cache',()=>{
    const live=create();

    live.observe(
        '|-item|'+enemy+'|Choice Scarf'
    );

    live.observe(
        '|-enditem|'+enemy+'|Choice Scarf'
    );

    live.observe(
        '|-item|'+enemy+'|Leftovers'
    );

    assert.equal(
        live.confirmedItems.get(enemy),
        'Leftovers'
    );
});

check('Life Orb recoil confirms item',()=>{
    const live=create();

    live.observe(
        '|-damage|'+enemy+
        '|90/100|[from] item: Life Orb'
    );

    assert.equal(
        live.confirmedItems.get(enemy),
        'Life Orb'
    );

    assert.equal(
        live.belief.get(enemy).observed.item,
        'Life Orb'
    );
});

check('Other Pokemon item is not attributed to enemy',()=>{
    const live=create();

    live.observe(
        '|-damage|'+enemy+
        '|90/100|[from] item: Life Orb|[of] '+own
    );

    assert.equal(
        live.confirmedItems.has(enemy),
        false
    );

    assert.equal(
        live.context.state.getPokemon(enemy).item,
        null
    );
});

function checkHistoricalItem(type,item){
    const live=create();

    live.confirmedItems.set(enemy,'Life Orb');

    let captured=null;

    live.belief={
        update(key,observed){
            captured=structuredClone(observed);
        },
        get(){
            return {contradictions:0};
        },
        addEvidence(){
            return true;
        }
    };

    live.process({
        type,
        id:'test-1',
        move:'Dragon Claw',
        enemyMove:'Thunderbolt',
        ownMove:'Dragon Claw',
        ownFirst:true,
        damage:20,
        beforeHP:100,
        afterHP:80,
        maxHP:100,
        context:{
            own:{species:'Garchomp'},
            enemy:{
                species:'Zapdos',
                item,
                moves:[]
            },
            enemyIdent:enemy,
            weather:null,
            field:{},
            sideConditions:{p1:{},p2:{}}
        }
    });

    assert.ok(captured);
    assert.equal(captured.item,item);
}

for(const type of ['order','damage','dealtDamage']){
    check(type+' unknown historical item preserved',()=>{
        checkHistoricalItem(type,null);
    });

    check(type+' removed historical item preserved',()=>{
        checkHistoricalItem(type,'');
    });
}

console.log('Observation snapshot scenarios:',count);
console.log('GEN4 OBSERVATION SNAPSHOT: PASS');
