'use strict';

const assert=require('node:assert/strict');
const {Dex}=require('pokemon-showdown');

const {
    generateEnemyItemCandidates:generate
}=require('../src/gen4_enemy_item_candidates');

const dex=Dex.mod('gen4');

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function get(species,stage=0,extra={},config={}){
    return generate({
        observed:{species,...extra},
        config,
        stage
    });
}

function item(result,name){
    return result.candidates.find(c=>c.item===name);
}

for(const species of [
    'Garchomp',
    'Zapdos',
    'Bronzong',
    'Heatran',
    'Infernape',
    'Suicune',
    'Metagross',
    'Snorlax',
    'Pikachu',
    'Marowak',
    'Clamperl',
    'Latios'
]){
    check(species+' candidate integrity',()=>{
        let previous=new Set();

        for(const stage of [0,1,2]){
            const result=get(species,stage);
            const names=result.candidates.map(c=>c.item);

            assert.equal(
                new Set(names).size,names.length
            );

            assert.ok(
                Math.abs(result.candidates.reduce(
                    (sum,c)=>sum+c.probability,0
                )-1)<1e-10
            );

            assert.equal(result.known,false);
            assert.equal(result.coverageConfirmed,false);

            for(const c of result.candidates){
                assert.ok(c.probability>0);

                if(c.item){
                    const data=dex.items.get(c.item);
                    assert.ok(data.exists);
                    assert.ok(data.gen<=4);
                    assert.ok(!data.isNonstandard);
                    assert.equal(data.name,c.item);
                }
            }

            for(const name of previous){
                assert.ok(names.includes(name));
            }

            previous=new Set(names);
        }
    });
}

check('Physical build weighting',()=>{
    const r=get('Garchomp',0,{
        moves:['Earthquake','Dragon Claw']
    },{evs:{atk:252,spe:252}});

    assert.ok(
        item(r,'Choice Band').weight>
        item(r,'Choice Specs').weight
    );
});

check('Special build weighting',()=>{
    const r=get('Zapdos',0,{
        moves:['Thunderbolt','Heat Wave']
    },{evs:{spa:252,spe:252}});

    assert.ok(
        item(r,'Choice Specs').weight>
        item(r,'Choice Band').weight
    );
});

check('Observed move changes weighting',()=>{
    const a=get('Infernape');
    const b=get('Infernape',0,{
        moves:['Close Combat','Fire Punch']
    });

    assert.ok(
        item(b,'Choice Band').weight>
        item(a,'Choice Band').weight
    );
});

check('Garchomp Yache Berry',()=>{
    assert.ok(item(get('Garchomp',1),'Yache Berry'));
});

check('Bronzong Occa Berry',()=>{
    assert.ok(item(get('Bronzong',1),'Occa Berry'));
});

check('Heatran Shuca Berry',()=>{
    assert.ok(item(get('Heatran',1),'Shuca Berry'));
});

check('Suicune Grass and Electric berries',()=>{
    const r=get('Suicune',1);

    assert.ok(item(r,'Rindo Berry'));
    assert.ok(item(r,'Wacan Berry'));
});

check('Pikachu Light Ball',()=>{
    assert.ok(item(get('Pikachu'),'Light Ball'));
});

check('Marowak Thick Club',()=>{
    assert.ok(item(get('Marowak'),'Thick Club'));
});

check('Clamperl dedicated items',()=>{
    const r=get('Clamperl');

    assert.ok(item(r,'Deep Sea Tooth'));
    assert.ok(item(r,'Deep Sea Scale'));
});

check('Latios Soul Dew',()=>{
    assert.ok(item(get('Latios'),'Soul Dew'));
});

check('Known item canonicalized',()=>{
    const r=get('Zapdos',0,{item:'lifeorb'});

    assert.equal(r.known,true);
    assert.equal(r.coverageConfirmed,true);
    assert.equal(r.candidates.length,1);
    assert.equal(r.candidates[0].item,'Life Orb');
    assert.equal(r.candidates[0].probability,1);
});

check('Confirmed no item',()=>{
    const r=get('Zapdos',2,{item:''});

    assert.equal(r.candidates.length,1);
    assert.equal(r.candidates[0].item,'');
    assert.equal(r.known,true);
});

check('Unknown item is not confirmed empty',()=>{
    const r=get('Zapdos',0,{item:null});

    assert.equal(r.known,false);
    assert.ok(r.candidates.length>1);
});

check('Invalid item rejected',()=>{
    assert.throws(()=>get('Zapdos',0,{
        item:'invalid-item'
    }));
});

check('Future generation item rejected',()=>{
    assert.throws(()=>get('Zapdos',0,{
        item:'Assault Vest'
    }));
});

check('Invalid stage rejected',()=>{
    assert.throws(()=>get('Zapdos',3));
});

check('Input immutability',()=>{
    const input={
        observed:{
            species:'Infernape',
            moves:['Close Combat'],
            item:null
        },
        config:{evs:{atk:252}},
        stage:1
    };

    const before=structuredClone(input);

    generate(input);

    assert.deepEqual(input,before);
});

assert.equal(count,30);

console.log('Item candidate scenarios:',count);
console.log('GEN4 ITEM CANDIDATES: PASS');
