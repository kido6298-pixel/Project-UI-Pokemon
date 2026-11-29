'use strict';

const assert=require('node:assert/strict');
const {Battle}=require('pokemon-showdown');
const {calculateGen4Speed}=require('../src/gen4_speed_modifiers');

const battle=new Battle({
    formatid:'gen4customgame',
    seed:[1,2,3,4]
});

battle.setPlayer('p1',{
    name:'Own',
    team:[{
        species:'Garchomp',
        ability:'Sand Veil',
        moves:['Protect'],
        nature:'Hardy',
        level:50
    }]
});

battle.setPlayer('p2',{
    name:'Enemy',
    team:[{
        species:'Snorlax',
        ability:'Immunity',
        moves:['Protect'],
        nature:'Hardy',
        level:50
    }]
});

const p=battle.sides[0].pokemon[0];
const enemy=battle.sides[1].pokemon[0];

const contexts=[
    {},
    {ability:'Swift Swim',weather:'RainDance'},
    {ability:'Swift Swim',weather:'SunnyDay'},
    {ability:'Swift Swim',weather:'RainDance',
     weatherSuppressed:true},
    {ability:'Chlorophyll',weather:'SunnyDay'},
    {ability:'Chlorophyll',weather:'RainDance'},
    {ability:'Chlorophyll',weather:'SunnyDay',
     weatherSuppressed:true},
    {tailwind:true},
    {ability:'Swift Swim',weather:'RainDance',
     tailwind:true},
    {ability:'Chlorophyll',weather:'SunnyDay',
     tailwind:true},
    {ability:'Slow Start',slowStartActive:true},
    {ability:'Slow Start',slowStartActive:false},
    {ability:'Slow Start',slowStartActive:true,
     tailwind:true},
    {ability:'Unburden',unburdenActive:true},
    {ability:'Unburden',unburdenActive:false},
    {ability:'Unburden',unburdenActive:true,
     tailwind:true},
    {ability:'Quick Feet',tailwind:true}
];

let checked=0;
let mismatchCount=0;
let maxError=0;
const mismatches=[];
const byContext={};

try{
    for(let i=0;i<contexts.length;i++){
        const context=contexts[i];

        const ability=context.ability || 'Sand Veil';

        p.ability=battle.dex.abilities.get(ability).id;

        enemy.ability=context.weatherSuppressed
            ? 'cloudnine'
            : 'immunity';

        battle.field.weather=battle.toID
            ? battle.toID(context.weather || '')
            : String(context.weather || '').toLowerCase();

        battle.field.weatherState={
            id:battle.field.weather
        };

        p.side.sideConditions={};
        p.volatiles={};

        if(context.tailwind){
            p.side.sideConditions.tailwind={
                id:'tailwind',
                target:p.side,
                duration:3
            };
        }

        p.abilityState={
            id:p.ability,
            target:p
        };

        if(context.slowStartActive){
            p.abilityState.counter=5;
        }

        if(context.unburdenActive){
            p.volatiles.unburden={
                id:'unburden',
                target:p
            };
        }

        if(ability==='Slow Start'){
            p.item='';
            p.status='';
            p.boosts.spe=0;
            p.storedStats.spe=100;

            const expectedProbe=
                (context.slowStartActive ? 50 : 100) *
                (context.tailwind ? 2 : 1);

            assert.equal(
                p.getStat('spe'),
                expectedProbe,
                'Slow Start reference setup'
            );

            console.log(JSON.stringify({
                probe:'Slow Start',
                active:!!context.slowStartActive,
                tailwind:!!context.tailwind,
                speed:p.getStat('spe')
            }));
        }

        let contextChecked=0;
        let contextMismatch=0;

        for(const item of [
            '',
            'choicescarf',
            'ironball',
            'leftovers'
        ]){
            p.item=item;

            for(const status of ['', 'par', 'brn']){
                p.status=status;

                for(let boost=-6;boost<=6;boost++){
                    p.boosts.spe=boost;

                    for(let baseSpeed=1;
                        baseSpeed<=300;
                        baseSpeed++){

                        p.storedStats.spe=baseSpeed;

                        const expected=p.getStat('spe');

                        const actual=calculateGen4Speed({
                            ...context,
                            baseSpeed,
                            boost,
                            ability,
                            item,
                            status
                        }).speed;

                        const error=Math.abs(
                            expected-actual
                        );

                        checked++;
                        contextChecked++;

                        maxError=Math.max(maxError,error);

                        if(error!==0){
                            mismatchCount++;
                            contextMismatch++;

                            if(mismatches.length<20){
                                mismatches.push({
                                    context:i,
                                    ability,
                                    item,
                                    status,
                                    baseSpeed,
                                    boost,
                                    expected,
                                    actual
                                });
                            }
                        }
                    }
                }
            }
        }

        byContext[i]={
            context,
            checked:contextChecked,
            mismatches:contextMismatch
        };
    }
}finally{
    battle.destroy();
}

console.log('=== CONTEXT RESULTS ===');

for(const [id,result] of Object.entries(byContext)){
    console.log(JSON.stringify({
        id,
        ...result
    }));
}

console.log('Context scenarios:',contexts.length);
console.log('Compared cases:',checked);
console.log('Mismatch count:',mismatchCount);
console.log('Maximum speed error:',maxError);

if(mismatches.length){
    console.log(JSON.stringify(mismatches,null,2));
}

assert.equal(mismatchCount,0);

console.log('GEN4 SPEED CONTEXT REFERENCE: PASS');
