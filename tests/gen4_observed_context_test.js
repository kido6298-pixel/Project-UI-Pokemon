'use strict';

const assert=require('node:assert/strict');

const {
    readEffect,
    buildObservedSpeedContext
}=require('../src/gen4_observed_context');

const normal={
    ability:'Pressure',
    item:'',
    volatileEffects:{}
};

const defaults={
    pokemon:normal,
    turn:3,
    weather:'',
    weatherSuppressed:false,
    tailwind:false,
    completeEffectHistory:true
};

let count=0;

function evaluate(pokemon={},options={}){
    return buildObservedSpeedContext({
        ...defaults,
        pokemon:{...normal,...pokemon},
        ...options
    });
}

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function deferred(result,reason){
    assert.equal(result.ready,false);
    assert.equal(result.context,null);
    assert.ok(result.reasons.includes(reason));
}

check('Known ordinary context',()=>{
    const r=evaluate();

    assert.equal(r.ready,true);
    assert.equal(r.context.embargo,false);
    assert.equal(r.context.gastroacid,false);
    assert.equal(r.context.activation,'inactive');
});

check('Unknown item',()=>{
    deferred(evaluate({item:null}),'unknown-item');
});

check('Unknown ability',()=>{
    deferred(evaluate({ability:null}),'unknown-ability');
});

check('Incomplete effect history',()=>{
    const r=evaluate({},{
        completeEffectHistory:false
    });

    deferred(r,'unknown-embargo');
    deferred(r,'unknown-gastroacid');
});

check('Explicitly observed inactive effects',()=>{
    const r=evaluate({
        volatileEffects:{
            embargo:{active:false},
            gastroacid:{active:false}
        }
    },{
        completeEffectHistory:false
    });

    assert.equal(r.ready,true);
});

check('Observed Embargo',()=>{
    const r=evaluate({
        item:'Choice Scarf',
        volatileEffects:{
            embargo:{active:true}
        }
    });

    assert.equal(r.ready,true);
    assert.equal(r.context.embargo,true);
});

check('Observed Gastro Acid',()=>{
    const r=evaluate({
        ability:'Klutz',
        item:'Choice Scarf',
        volatileEffects:{
            gastroacid:{active:true}
        }
    });

    assert.equal(r.ready,true);
    assert.equal(r.context.gastroacid,true);
});

check('Unknown Slow Start',()=>{
    deferred(
        evaluate({ability:'Slow Start'}),
        'unknown-slowstart'
    );
});

check('Active Slow Start',()=>{
    const r=evaluate({
        ability:'Slow Start',
        volatileEffects:{
            slowstart:{active:true}
        }
    });

    assert.equal(r.ready,true);
    assert.equal(r.context.slowStartActive,true);
});

check('Ended Slow Start',()=>{
    const r=evaluate({
        ability:'Slow Start',
        volatileEffects:{
            slowstart:{active:false}
        }
    });

    assert.equal(r.ready,true);
    assert.equal(r.context.slowStartActive,false);
});

check('Suppressed Slow Start',()=>{
    const r=evaluate({
        ability:'Slow Start',
        volatileEffects:{
            gastroacid:{active:true}
        }
    });

    assert.equal(r.ready,true);
    assert.equal(r.context.slowStartActive,false);
});

check('Unburden with held item',()=>{
    const r=evaluate({
        ability:'Unburden',
        item:'Leftovers'
    });

    assert.equal(r.ready,true);
    assert.equal(r.context.unburdenActive,false);
});

check('Unburden without held item',()=>{
    deferred(
        evaluate({ability:'Unburden'}),
        'unknown-unburden'
    );
});

check('Item loss alone is insufficient',()=>{
    deferred(evaluate({
        ability:'Unburden',
        lastItemLoss:{
            item:'Sitrus Berry',
            observedTurn:2
        }
    }),'unknown-unburden');
});

check('Unknown Tailwind',()=>{
    deferred(
        evaluate({},{tailwind:null}),
        'unknown-tailwind'
    );
});

check('Known Tailwind',()=>{
    const r=evaluate({},{tailwind:true});

    assert.equal(r.ready,true);
    assert.equal(r.context.tailwind,true);
});

check('Unknown weather suppression',()=>{
    deferred(evaluate({},{
        weather:'RainDance',
        weatherSuppressed:null
    }),'unknown-weather-suppression');
});

check('Known weather suppression',()=>{
    const r=evaluate({},{
        weather:'RainDance',
        weatherSuppressed:true
    });

    assert.equal(r.ready,true);
    assert.equal(r.context.weatherSuppressed,true);
});

for(const item of ['Quick Claw','Custap Berry']){
    check(item+' unknown activation',()=>{
        deferred(
            evaluate({item}),
            'unknown-order-activation'
        );
    });

    check(item+' suppressed by Embargo',()=>{
        const r=evaluate({
            item,
            volatileEffects:{
                embargo:{active:true}
            }
        });

        assert.equal(r.ready,true);
        assert.equal(r.context.embargo,true);
    });

    check(item+' suppressed by Klutz',()=>{
        const r=evaluate({
            item,
            ability:'Klutz'
        });

        assert.equal(r.ready,true);
    });
}

check('Current Custap activation after consumption',()=>{
    deferred(evaluate({
        item:'',
        lastOrderActivation:{
            item:'Custap Berry',
            observedTurn:3
        }
    }),'activation-requires-historical-item');
});

check('Previous activation does not affect current turn',()=>{
    const r=evaluate({
        item:'',
        lastOrderActivation:{
            item:'Custap Berry',
            observedTurn:2
        }
    });

    assert.equal(r.ready,true);
});

check('Unknown effect stays unknown',()=>{
    assert.equal(readEffect(normal,'embargo'),null);
});

check('Invalid turn rejected',()=>{
    assert.throws(()=>evaluate({},{turn:-1}));
});

check('Invalid flag rejected',()=>{
    assert.throws(()=>evaluate({},{tailwind:'false'}));
});

check('Input immutability',()=>{
    const before=structuredClone(defaults);

    buildObservedSpeedContext(defaults);

    assert.deepEqual(defaults,before);
});

console.log('Observed context scenarios:',count);
console.log('GEN4 OBSERVED CONTEXT: PASS');
