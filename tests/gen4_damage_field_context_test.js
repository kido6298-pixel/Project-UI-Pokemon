'use strict';

const assert=require('node:assert/strict');

const {
    resolveDamageFieldContext:resolve
}=require('../src/gen4_damage_field_context');

const {
    predictDamage
}=require('../src/damage');

const {
    resolveDamageEffectContext
}=require('../src/gen4_damage_effect_context');

const defaults={
    weather:'',
    reflect:false,
    lightScreen:false,
    gravity:false,
    trickRoom:false
};

const attacker={
    species:'Infernape',
    level:50,
    nature:'Hardy',
    ability:'Pressure',
    item:'',
    evs:{atk:252,spa:252}
};

const defender={
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Pressure',
    item:'',
    evs:{hp:252}
};

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function field(options={}){
    const result=resolve({
        ...defaults,
        ...options
    });

    assert.equal(result.ready,true);
    return result.field;
}

function calc(a={},d={},move='Flamethrower',f={}){
    return predictDamage({
        attacker:{...attacker,...a},
        defender:{...defender,...d},
        move,
        field:f
    });
}

function equal(a,b){
    assert.deepEqual(a.rolls,b.rolls);
}

for(const [input,expected] of [
    ['',undefined],
    ['none',undefined],
    ['Sun','Sun'],
    ['SunnyDay','Sun'],
    ['Rain','Rain'],
    ['RainDance','Rain'],
    ['Sand','Sand'],
    ['Sandstorm','Sand'],
    ['Hail','Hail']
]){
    check('Weather mapping '+(input||'clear'),()=>{
        assert.equal(
            field({weather:input}).weather,
            expected
        );
    });
}

for(const key of Object.keys(defaults)){
    check('Unknown '+key+' deferred',()=>{
        const result=resolve({
            ...defaults,
            [key]:null
        });

        assert.equal(result.ready,false);
        assert.equal(result.field,null);
        assert.equal(result.reasons.length,1);
    });
}

check('Missing context deferred',()=>{
    const result=resolve();

    assert.equal(result.ready,false);
    assert.equal(result.reasons.length,5);
});

check('Unsupported weather deferred',()=>{
    const result=resolve({
        ...defaults,
        weather:'Heavy Rain'
    });

    assert.equal(result.ready,false);
    assert.ok(
        result.reasons.includes('unsupported-weather')
    );
});

check('Invalid weather rejected',()=>{
    assert.throws(()=>resolve({
        ...defaults,
        weather:123
    }),TypeError);
});

check('Invalid field flag rejected',()=>{
    assert.throws(()=>resolve({
        ...defaults,
        reflect:'false'
    }),TypeError);
});

check('Clear field equivalence',()=>{
    equal(calc(),calc({}, {}, 'Flamethrower',field()));
});

check('Sun equivalence',()=>{
    equal(
        calc({}, {}, 'Flamethrower',
            field({weather:'SunnyDay'})),
        calc({}, {}, 'Flamethrower',{
            weather:'Sun'
        })
    );
});

check('Rain equivalence',()=>{
    equal(
        calc({}, {}, 'Flamethrower',
            field({weather:'RainDance'})),
        calc({}, {}, 'Flamethrower',{
            weather:'Rain'
        })
    );
});

check('Sand special defense',()=>{
    const d={species:'Tyranitar'};

    assert.ok(
        calc({},d,'Surf',
            field({weather:'Sandstorm'})).average
        <calc({},d,'Surf').average
    );
});

check('Reflect physical damage',()=>{
    assert.ok(
        calc({}, {}, 'Close Combat',
            field({reflect:true})).average
        <calc({}, {}, 'Close Combat').average
    );
});

check('Reflect special damage unchanged',()=>{
    equal(
        calc({}, {}, 'Flamethrower',
            field({reflect:true})),
        calc()
    );
});

check('Light Screen special damage',()=>{
    assert.ok(
        calc({}, {}, 'Flamethrower',
            field({lightScreen:true})).average
        <calc().average
    );
});

check('Light Screen physical damage unchanged',()=>{
    equal(
        calc({}, {}, 'Close Combat',
            field({lightScreen:true})),
        calc({}, {}, 'Close Combat')
    );
});

check('Both screens',()=>{
    const f=field({
        reflect:true,
        lightScreen:true
    });

    assert.ok(
        calc({}, {}, 'Close Combat',f).average
        <calc({}, {}, 'Close Combat').average
    );

    assert.ok(
        calc({}, {}, 'Flamethrower',f).average
        <calc().average
    );
});

check('Gravity Flying immunity',()=>{
    const d={
        species:'Zapdos',
        ability:'Pressure'
    };

    assert.equal(
        calc({},d,'Earthquake').max,0
    );

    assert.ok(
        calc({},d,'Earthquake',
            field({gravity:true})).min>0
    );
});

check('Gravity Levitate immunity',()=>{
    const d={
        species:'Bronzong',
        ability:'Levitate'
    };

    assert.equal(
        calc({},d,'Earthquake').max,0
    );

    assert.ok(
        calc({},d,'Earthquake',
            field({gravity:true})).min>0
    );
});

check('Trick Room ordinary damage unchanged',()=>{
    equal(
        calc({}, {}, 'Flamethrower',
            field({trickRoom:true})),
        calc()
    );
});

check('Gen IV Facade burn penalty',()=>{
    equal(
        calc({status:'brn'}, {}, 'Facade'),
        calc({}, {}, 'Facade')
    );
});

check('Facade poison boost',()=>{
    assert.ok(
        calc({status:'psn'}, {}, 'Facade').average
        >calc({}, {}, 'Facade').average
    );
});

check('Weather and ability suppression integration',()=>{
    const d={
        ...defender,
        ability:'Cloud Nine'
    };

    const rain=field({weather:'RainDance'});

    equal(
        calc({},d,'Flamethrower',rain),
        calc()
    );

    const resolved=resolveDamageEffectContext({
        config:d,
        embargo:false,
        gastroacid:true
    });

    assert.equal(resolved.ready,true);

    equal(
        calc({},resolved.config,'Flamethrower',rain),
        calc({}, {}, 'Flamethrower',rain)
    );
});

check('Item suppression and field integration',()=>{
    const a={
        ...attacker,
        item:'Life Orb'
    };

    const resolved=resolveDamageEffectContext({
        config:a,
        embargo:true,
        gastroacid:false
    });

    assert.equal(resolved.ready,true);

    const sun=field({weather:'SunnyDay'});

    equal(
        calc(resolved.config,{},'Flamethrower',sun),
        calc({}, {}, 'Flamethrower',sun)
    );
});

check('Input immutability',()=>{
    const input={
        ...defaults,
        weather:'RainDance',
        reflect:true
    };

    const before=structuredClone(input);

    resolve(input);

    assert.deepEqual(input,before);
});

console.log('Damage field scenarios:',count);
console.log('GEN4 DAMAGE FIELD CONTEXT: PASS');
