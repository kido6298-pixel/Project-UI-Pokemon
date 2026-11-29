'use strict';

const assert=require('node:assert/strict');

const {
    resolveDamageEffectContext
}=require('../src/gen4_damage_effect_context');

const {
    predictDamage
}=require('../src/damage');

const attacker={
    species:'Infernape',
    level:50,
    nature:'Hardy',
    evs:{atk:252,spa:252},
    ability:'Pressure',
    item:''
};

const defender={
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    evs:{hp:252},
    ability:'Pressure',
    item:''
};

function calc(a={},d={},move='Flamethrower',field={}){
    return predictDamage({
        attacker:{...attacker,...a},
        defender:{...defender,...d},
        move,
        field
    });
}

function resolve(config,flags={}){
    const result=resolveDamageEffectContext({
        config,
        embargo:false,
        gastroacid:false,
        ...flags
    });

    assert.equal(result.ready,true);

    return result.config;
}

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function equal(a,b){
    assert.deepEqual(a.rolls,b.rolls);
}

const base=calc();

for(const item of [
    'Life Orb',
    'Choice Specs',
    'Charcoal',
    'Wise Glasses'
]){
    const config={
        ...attacker,
        ability:'Klutz',
        item
    };

    check(item+' active',()=>{
        assert.ok(
            calc(resolve({...attacker,item})).average
            >base.average
        );
    });

    check(item+' Klutz suppression',()=>{
        equal(calc(resolve(config)),base);
    });

    check(item+' Gastro Acid restoration',()=>{
        const resolved=resolve(config,{
            gastroacid:true
        });

        assert.equal(resolved.item,item);
        equal(calc(resolved),calc({item}));
    });

    check(item+' Embargo suppression',()=>{
        equal(
            calc(resolve({...attacker,item},{
                embargo:true
            })),
            base
        );
    });

    check(item+' combined suppression',()=>{
        equal(
            calc(resolve(config,{
                gastroacid:true,
                embargo:true
            })),
            base
        );
    });
}

check('Active ability preserved',()=>{
    const config={
        ...defender,
        ability:'Thick Fat'
    };

    assert.equal(
        resolve(config).ability,
        'Thick Fat'
    );

    equal(calc({},resolve(config)),calc({},config));
    assert.ok(calc({},config).average<base.average);
});

check('Gastro Acid removes Thick Fat',()=>{
    equal(
        calc({},resolve({
            ...defender,
            ability:'Thick Fat'
        },{gastroacid:true})),
        base
    );
});

check('Flash Fire activation preserved',()=>{
    const config={
        ...attacker,
        ability:'Flash Fire',
        abilityOn:true
    };

    equal(calc(resolve(config)),calc(config));
    assert.ok(calc(config).average>base.average);
});

check('Suppressed activation cleared',()=>{
    const config=resolve({
        ...attacker,
        ability:'Flash Fire',
        abilityOn:true
    },{gastroacid:true});

    assert.equal(config.abilityOn,false);
    equal(calc(config),base);
});

check('Weather suppression removed',()=>{
    const config={
        ...defender,
        ability:'Cloud Nine'
    };

    equal(
        calc({},resolve(config,{
            gastroacid:true
        }),'Flamethrower',{weather:'Rain'}),
        calc({}, {}, 'Flamethrower',{
            weather:'Rain'
        })
    );
});

check('Defensive berry suppression',()=>{
    equal(
        calc({},resolve({
            ...defender,
            item:'Chople Berry'
        },{embargo:true}),'Close Combat'),
        calc({}, {}, 'Close Combat')
    );
});

for(const [name,config,flags,reason] of [
    [
        'Unknown ability',
        {...attacker,ability:null},
        {},
        'unknown-ability'
    ],
    [
        'Unknown item',
        {...attacker,item:null},
        {},
        'unknown-item'
    ],
    [
        'Unknown Embargo',
        attacker,
        {embargo:null},
        'unknown-embargo'
    ],
    [
        'Unknown Gastro Acid',
        attacker,
        {gastroacid:null},
        'unknown-gastro-acid'
    ]
]){
    check(name+' deferred',()=>{
        const result=resolveDamageEffectContext({
            config,
            embargo:false,
            gastroacid:false,
            ...flags
        });

        assert.equal(result.ready,false);
        assert.equal(result.config,null);
        assert.ok(result.reasons.includes(reason));
    });
}

check('Missing flags deferred',()=>{
    const result=resolveDamageEffectContext({
        config:attacker
    });

    assert.equal(result.ready,false);
    assert.equal(result.reasons.length,2);
});

check('Invalid flag rejected',()=>{
    assert.throws(()=>resolveDamageEffectContext({
        config:attacker,
        embargo:'false',
        gastroacid:false
    }),TypeError);
});

check('Known empty item accepted',()=>{
    assert.equal(resolve(attacker).item,'');
});

check('Ordinary config preserved',()=>{
    assert.deepEqual(resolve(attacker),attacker);
});

check('Input and nested state immutability',()=>{
    const config={
        ...attacker,
        boosts:{spa:2},
        ability:'Klutz',
        item:'Life Orb'
    };

    const before=structuredClone(config);

    const result=resolve(config,{
        gastroacid:true,
        embargo:true
    });

    result.boosts.spa=6;
    result.evs.spa=0;

    assert.deepEqual(config,before);
});

assert.equal(count,35);

console.log('Damage effect context scenarios:',count);
console.log('GEN4 DAMAGE EFFECT CONTEXT: PASS');
