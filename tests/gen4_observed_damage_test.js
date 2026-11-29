'use strict';

const assert=require('node:assert/strict');

const {
    predictObservedDamage:predict
}=require('../src/gen4_observed_damage');

const {
    predictDamage
}=require('../src/damage');

const {
    getDamageLikelihood
}=require('../src/gen4_damage_distribution');

const defaults={
    attacker:{
        species:'Infernape',
        level:50,
        nature:'Hardy',
        ability:'Pressure',
        item:'',
        evs:{atk:252,spa:252}
    },
    defender:{
        species:'Snorlax',
        level:50,
        nature:'Hardy',
        ability:'Immunity',
        item:''
    },
    attackerEffects:{
        embargo:false,
        gastroacid:false
    },
    defenderEffects:{
        embargo:false,
        gastroacid:false
    },
    fieldContext:{
        weather:'',
        reflect:false,
        lightScreen:false,
        gravity:false,
        trickRoom:false
    },
    move:'Flamethrower',
    critical:false,
    completeContext:true
};

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function run(options={}){
    return predict({
        ...structuredClone(defaults),
        ...options
    });
}

function ready(options={}){
    const r=run(options);
    assert.equal(r.ready,true);
    return r;
}

function defer(options,reason){
    const r=run(options);

    assert.equal(r.ready,false);
    assert.equal(r.prediction,null);
    assert.equal(r.distribution,null);
    assert.ok(r.reasons.includes(reason));
}

check('Ordinary damage equivalence',()=>{
    const r=ready();

    const ref=predictDamage({
        attacker:defaults.attacker,
        defender:defaults.defender,
        move:defaults.move
    });

    assert.deepEqual(
        r.prediction.rolls,ref.rolls
    );
});

check('Critical damage',()=>{
    assert.ok(
        ready({critical:true}).prediction.average>
        ready().prediction.average
    );
});

check('Unknown critical state',()=>{
    defer(
        {critical:null},
        'unknown-critical-state'
    );
});

check('Incomplete observation',()=>{
    defer(
        {completeContext:false},
        'incomplete-damage-context'
    );
});

check('Unknown attacker item',()=>{
    defer({
        attacker:{
            ...defaults.attacker,
            item:null
        }
    },'attacker:unknown-item');
});

check('Unknown defender ability',()=>{
    defer({
        defender:{
            ...defaults.defender,
            ability:null
        }
    },'defender:unknown-ability');
});

check('Unknown Embargo',()=>{
    defer({
        attackerEffects:{
            embargo:null,
            gastroacid:false
        }
    },'attacker:unknown-embargo');
});

check('Unknown Gravity',()=>{
    defer({
        fieldContext:{
            ...defaults.fieldContext,
            gravity:null
        }
    },'field:unknown-gravity');
});

check('Unknown weather',()=>{
    defer({
        fieldContext:{
            ...defaults.fieldContext,
            weather:null
        }
    },'field:unknown-weather');
});

for(const move of [
    'Bullet Seed','Fissure','Seismic Toss',
    'Hidden Power Ice','Eruption','Gyro Ball'
]){
    check(move+' deferred',()=>{
        defer({move},'unsupported-move');
    });
}

check('Life Orb',()=>{
    const a={
        ...defaults.attacker,
        item:'Life Orb'
    };

    assert.ok(
        ready({attacker:a}).prediction.average>
        ready().prediction.average
    );
});

check('Life Orb suppressed',()=>{
    const r=ready({
        attacker:{
            ...defaults.attacker,
            item:'Life Orb'
        },
        attackerEffects:{
            embargo:true,
            gastroacid:false
        }
    });

    assert.deepEqual(
        r.prediction.rolls,
        ready().prediction.rolls
    );
});

check('Thick Fat suppressed',()=>{
    const d={
        ...defaults.defender,
        ability:'Thick Fat'
    };

    const active=ready({defender:d});

    const suppressed=ready({
        defender:d,
        defenderEffects:{
            embargo:false,
            gastroacid:true
        }
    });

    assert.ok(
        suppressed.prediction.average>
        active.prediction.average
    );
});

check('Rain and Life Orb',()=>{
    const a={
        ...defaults.attacker,
        item:'Life Orb'
    };

    const r=ready({
        attacker:a,
        fieldContext:{
            ...defaults.fieldContext,
            weather:'RainDance'
        }
    });

    const ref=predictDamage({
        attacker:a,
        defender:defaults.defender,
        move:defaults.move,
        field:{weather:'Rain'}
    });

    assert.deepEqual(
        r.prediction.rolls,ref.rolls
    );
});

check('Critical ignores Light Screen',()=>{
    const r=ready({
        critical:true,
        fieldContext:{
            ...defaults.fieldContext,
            lightScreen:true
        }
    });

    assert.deepEqual(
        r.prediction.rolls,
        ready({critical:true}).prediction.rolls
    );
});

check('Type immunity',()=>{
    const r=ready({
        defender:{
            ...defaults.defender,
            species:'Gengar'
        },
        move:'Close Combat'
    });

    assert.equal(r.distribution.mode,'immune');
    assert.equal(
        getDamageLikelihood(r.distribution,0),1
    );
});

check('Gravity and Levitate',()=>{
    const d={
        ...defaults.defender,
        species:'Bronzong',
        ability:'Levitate'
    };

    assert.equal(
        ready({
            defender:d,
            move:'Earthquake'
        }).prediction.max,
        0
    );

    assert.ok(
        ready({
            defender:d,
            move:'Earthquake',
            fieldContext:{
                ...defaults.fieldContext,
                gravity:true
            }
        }).prediction.min>0
    );
});

check('Unknown Flash Fire activation',()=>{
    defer({
        attacker:{
            ...defaults.attacker,
            ability:'Flash Fire'
        }
    },'attacker:unknown-ability-activation');
});

check('Explicit Flash Fire activation',()=>{
    const a={
        ...defaults.attacker,
        ability:'Flash Fire'
    };

    assert.ok(
        ready({
            attacker:{...a,abilityOn:true}
        }).prediction.average>
        ready({
            attacker:{...a,abilityOn:false}
        }).prediction.average
    );
});

check('Entry ability deferred',()=>{
    defer({
        defender:{
            ...defaults.defender,
            ability:'Intimidate'
        }
    },'defender:unsupported-entry-ability');
});

check('Distribution likelihood',()=>{
    const r=ready();

    for(const value of new Set(
        r.prediction.rolls
    )){
        assert.equal(
            getDamageLikelihood(
                r.distribution,value
            ),
            r.prediction.rolls.filter(
                n=>n===value
            ).length/16
        );
    }
});

check('Input immutability',()=>{
    const input=structuredClone(defaults);
    const before=structuredClone(input);

    predict(input);

    assert.deepEqual(input,before);
});

console.log('Observed damage scenarios:',count);
console.log('GEN4 OBSERVED DAMAGE: PASS');
