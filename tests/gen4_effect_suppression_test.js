'use strict';

const assert=require('node:assert/strict');
const {Battle}=require('pokemon-showdown');

const {
    resolveGen4Effects
}=require('../src/gen4_effect_suppression');

const {
    calculateGen4Speed
}=require('../src/gen4_speed_modifiers');

const {
    getOrderModifier,
    predictGen4ActionOrder
}=require('../src/gen4_action_order');

const battle=new Battle({
    formatid:'gen4customgame',
    seed:[1,2,3,4]
});

for(const side of ['p1','p2']){
    battle.setPlayer(side,{
        name:side,
        team:[{
            species:'Snorlax',
            ability:'Immunity',
            moves:['Protect'],
            nature:'Hardy',
            level:50
        }]
    });
}

const p=battle.sides[0].active[0];

const items=[
    '',
    'choicescarf',
    'ironball',
    'machobrace',
    'powerweight',
    'powerbracer',
    'powerbelt',
    'powerlens',
    'powerband',
    'poweranklet',
    'quickclaw',
    'custapberry',
    'laggingtail',
    'fullincense'
];

const contexts=[
    {},
    {ability:'klutz'},
    {embargo:true},
    {gastroacid:true},
    {ability:'klutz',gastroacid:true},
    {ability:'klutz',embargo:true},
    {ability:'quickfeet',status:'par'},
    {ability:'quickfeet',status:'par',gastroacid:true},
    {ability:'swiftswim',weather:'raindance'},
    {ability:'swiftswim',weather:'raindance',gastroacid:true},
    {ability:'stall'},
    {ability:'stall',gastroacid:true},
    {ability:'stall',embargo:true},
    {ability:'chlorophyll',weather:'sunnyday'},
    {ability:'chlorophyll',weather:'sunnyday',gastroacid:true}
];

let speedChecks=0;
let suppressionChecks=0;
let orderChecks=0;

try{
    for(const context of contexts){
        p.ability=context.ability || 'immunity';

        p.abilityState={
            id:p.ability,
            target:p
        };

        p.status=context.status || '';
        p.volatiles={};

        battle.field.weather=context.weather || '';

        battle.field.weatherState={
            id:battle.field.weather
        };

        for(const id of ['embargo','gastroacid']){
            if(context[id]){
                p.volatiles[id]={
                    id,
                    target:p,
                    duration:5
                };
            }
        }

        for(const item of items){
            p.item=item;

            p.itemState={
                id:item,
                target:p
            };

            const input={
                ...context,
                ability:p.ability,
                item
            };

            const effects=resolveGen4Effects(input);

            assert.equal(
                effects.ignoringItem,
                p.ignoringItem(),
                JSON.stringify(input)
            );

            assert.equal(
                effects.ignoringAbility,
                p.ignoringAbility(),
                JSON.stringify(input)
            );

            suppressionChecks++;

            const referencePriority=battle.runEvent(
                'FractionalPriority',
                p,
                null,
                battle.dex.moves.get('tackle'),
                0
            );

            assert.equal(
                getOrderModifier({
                    ...input,
                    activation:'inactive'
                }),
                Math.round(referencePriority*10),
                JSON.stringify(input)
            );

            orderChecks++;

            for(let boost=-6;boost<=6;boost++){
                p.boosts.spe=boost;

                for(let baseSpeed=1;baseSpeed<=300;baseSpeed++){
                    p.storedStats.spe=baseSpeed;

                    const actual=calculateGen4Speed({
                        ...input,
                        baseSpeed,
                        boost
                    }).speed;

                    const expected=p.getStat('spe');

                    assert.equal(
                        actual,
                        expected,
                        JSON.stringify({
                            ...input,baseSpeed,boost
                        })
                    );

                    speedChecks++;
                }
            }
        }
    }
}finally{
    battle.destroy();
}

for(const item of [
    'Quick Claw',
    'Custap Berry',
    'Lagging Tail',
    'Full Incense'
]){
    for(const suppression of [
        {ability:'Klutz'},
        {embargo:true}
    ]){
        const r=predictGen4ActionOrder({
            attacker:{
                speed:150,
                item,
                ...suppression
            },
            defender:{speed:50}
        });

        assert.equal(r.firstChance,1);
        assert.equal(r.speedEvidence,true);
    }
}

assert.equal(
    predictGen4ActionOrder({
        attacker:{
            speed:150,
            ability:'Stall',
            gastroacid:true
        },
        defender:{speed:50}
    }).firstChance,
    1
);

assert.equal(
    predictGen4ActionOrder({
        attacker:{
            speed:150,
            item:'Lagging Tail',
            ability:'Klutz',
            gastroacid:true
        },
        defender:{speed:50}
    }).firstChance,
    0
);

assert.equal(
    calculateGen4Speed({
        baseSpeed:100,
        ability:'Unburden',
        item:'Leftovers',
        embargo:true,
        unburdenActive:true
    }).speed,
    100
);

assert.throws(()=>resolveGen4Effects({
    embargo:'unknown'
}));

assert.throws(()=>resolveGen4Effects({
    gastroacid:null
}));

console.log('Contexts:',contexts.length);
console.log('Items:',items.length);
console.log('Suppression checks:',suppressionChecks);
console.log('Order modifier checks:',orderChecks);
console.log('Speed checks:',speedChecks);
console.log('Additional integration checks: 11');
console.log('GEN4 EFFECT SUPPRESSION: PASS');
