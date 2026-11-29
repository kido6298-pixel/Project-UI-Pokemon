'use strict';

const assert=require('node:assert/strict');
const {Battle}=require('pokemon-showdown');

const {
    calculateGen4Speed,
    roundHalfDown
}=require('../src/gen4_speed_modifiers');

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

const cases=[
    ['Normal','Sand Veil','',''],
    ['Paralysis','Sand Veil','','par'],
    ['Scarf','Sand Veil','choicescarf',''],
    ['Scarf + Paralysis','Sand Veil','choicescarf','par'],
    ['Quick Feet','Quick Feet','','par'],
    ['Quick Feet + Scarf','Quick Feet','choicescarf','par'],
    ['Quick Feet inactive','Quick Feet','',''],
    ['Quick Feet burn','Quick Feet','','brn'],
    ['Magic Guard paralysis','Magic Guard','','par']
];

for(const item of [
    'ironball',
    'machobrace',
    'powerweight',
    'powerbracer',
    'powerbelt',
    'powerlens',
    'powerband',
    'poweranklet'
]){
    cases.push([item,'Sand Veil',item,'']);
    cases.push([item+' + paralysis','Sand Veil',item,'par']);
    cases.push([item+' + Quick Feet','Quick Feet',item,'par']);
}

let checked=0;
let mismatchCount=0;
let maxError=0;
const mismatches=[];

try{
    for(const [name,ability,item,status] of cases){
        p.ability=battle.dex.abilities.get(ability).id;
        p.item=item;
        p.status=status;

        for(let boost=-6;boost<=6;boost++){
            p.boosts.spe=boost;

            for(let baseSpeed=1;baseSpeed<=300;baseSpeed++){
                p.storedStats.spe=baseSpeed;

                const expected=p.getStat('spe');

                const actual=calculateGen4Speed({
                    baseSpeed,
                    boost,
                    ability,
                    item,
                    status
                }).speed;

                const error=Math.abs(expected-actual);

                checked++;
                maxError=Math.max(maxError,error);

                if(error!==0){
                    mismatchCount++;

                    if(mismatches.length<30){
                        mismatches.push({
                            name,
                            baseSpeed,
                            boost,
                            expected,
                            actual,
                            error
                        });
                    }
                }
            }
        }
    }
}finally{
    battle.destroy();
}

assert.equal(roundHalfDown(17.75),18);
assert.equal(roundHalfDown(18.5),18);
assert.equal(roundHalfDown(18.75),19);

assert.throws(()=>calculateGen4Speed({
    baseSpeed:0
}));

assert.throws(()=>calculateGen4Speed({
    baseSpeed:100,
    boost:7
}));

assert.equal(calculateGen4Speed({
    baseSpeed:71,
    item:'Choice Scarf',
    status:'par'
}).speed,27);

console.log('Modifier scenarios:',cases.length);
console.log('Compared cases:',checked);
console.log('Mismatch count:',mismatchCount);
console.log('Maximum speed error:',maxError);

if(mismatches.length){
    console.log(JSON.stringify(mismatches,null,2));
}

assert.equal(mismatchCount,0);

console.log('Input validation: PASS');
console.log('GEN4 SPEED MODIFIERS TEST: PASS');
