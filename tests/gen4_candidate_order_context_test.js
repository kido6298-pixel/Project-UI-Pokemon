'use strict';

const assert=require('node:assert/strict');

const {
    evaluateCandidateOrder,
    evaluateCandidateOrders
}=require('../src/gen4_candidate_order_context');

const own={
    species:'Garchomp',
    level:50,
    nature:'Jolly',
    evs:{atk:252,spe:252},
    ability:'Sand Veil',
    item:''
};

const enemy={
    species:'Zapdos',
    level:50,
    nature:'Timid',
    evs:{spa:252,spe:252},
    ability:'Pressure',
    item:''
};

const defaults={
    own,
    enemy,
    ownObserved:{
        ability:'Sand Veil',
        item:'',
        volatileEffects:{}
    },
    enemyObserved:{
        ability:null,
        item:null,
        volatileEffects:{}
    },
    turn:3,
    weather:'',
    ownTailwind:false,
    enemyTailwind:false,
    trickRoom:false,
    ownPriority:0,
    enemyPriority:0,
    completeEffectHistory:true
};

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function evaluate(options={}){
    return evaluateCandidateOrder({
        ...defaults,
        ...options
    });
}

function expectOrder(options,chance){
    const r=evaluate(options);

    assert.equal(
        r.ready,true,
        JSON.stringify(r.reasons)
    );

    assert.equal(
        r.prediction.firstChance,
        chance
    );

    return r;
}

function expectDeferred(options,reason){
    const r=evaluate(options);

    assert.equal(r.ready,false);
    assert.equal(r.prediction,null);
    assert.ok(
        r.reasons.includes(reason),
        JSON.stringify(r.reasons)
    );
}

check('Unknown enemy item and ability use candidate',()=>{
    expectOrder({},1);
});

check('Choice Scarf candidate',()=>{
    expectOrder({
        enemy:{...enemy,item:'Choice Scarf'}
    },0);
});

check('Confirmed item conflict',()=>{
    expectDeferred({
        enemyObserved:{item:'Choice Scarf'}
    },'enemy:candidate-item-conflict');
});

check('Confirmed ability conflict',()=>{
    expectDeferred({
        enemyObserved:{ability:'Static'}
    },'enemy:candidate-ability-conflict');
});

check('Missing candidate item',()=>{
    expectDeferred({
        enemy:{...enemy,item:null}
    },'enemy:unknown-candidate-item');
});

check('Missing candidate ability',()=>{
    expectDeferred({
        enemy:{...enemy,ability:null}
    },'enemy:unknown-candidate-ability');
});

check('Unknown weather',()=>{
    expectDeferred({
        weather:null
    },'unknown-weather');
});

check('Unknown Trick Room',()=>{
    expectDeferred({
        trickRoom:null
    },'unknown-trick-room');
});

check('Unknown priority',()=>{
    expectDeferred({
        ownPriority:null
    },'unknown-move-priority');
});

check('Trick Room',()=>{
    expectOrder({trickRoom:true},0);
});

check('Enemy Tailwind',()=>{
    expectOrder({enemyTailwind:true},0);
});

check('Unknown Tailwind',()=>{
    expectDeferred({
        enemyTailwind:null
    },'enemy:unknown-tailwind');
});

check('Incomplete history',()=>{
    expectDeferred({
        completeEffectHistory:false
    },'enemy:unknown-embargo');
});

check('Swift Swim candidate',()=>{
    expectOrder({
        weather:'RainDance',
        enemy:{...enemy,ability:'Swift Swim'}
    },0);
});

check('Own Cloud Nine suppresses enemy Swift Swim',()=>{
    const r=expectOrder({
        own:{...own,ability:'Cloud Nine'},
        ownObserved:{
            ...defaults.ownObserved,
            ability:'Cloud Nine'
        },
        enemy:{...enemy,ability:'Swift Swim'},
        weather:'RainDance'
    },1);

    assert.equal(
        r.enemyContext.weatherSuppressed,true
    );
});

check('Enemy Air Lock suppresses own Swift Swim',()=>{
    const r=expectOrder({
        own:{
            ...own,
            ability:'Swift Swim',
            nature:'Brave',
            evs:{}
        },
        ownObserved:{
            ...defaults.ownObserved,
            ability:'Swift Swim'
        },
        enemy:{...enemy,ability:'Air Lock'},
        weather:'RainDance'
    },0);

    assert.equal(
        r.ownContext.weatherSuppressed,true
    );
});

check('Suppressed Cloud Nine',()=>{
    expectOrder({
        own:{...own,ability:'Cloud Nine'},
        ownObserved:{
            ...defaults.ownObserved,
            ability:'Cloud Nine',
            volatileEffects:{
                gastroacid:{active:true}
            }
        },
        enemy:{...enemy,ability:'Swift Swim'},
        weather:'RainDance'
    },0);
});

check('Embargo suppresses candidate Scarf',()=>{
    expectOrder({
        enemy:{...enemy,item:'Choice Scarf'},
        enemyObserved:{
            volatileEffects:{
                embargo:{active:true}
            }
        }
    },1);
});

check('Quick Claw unknown activation',()=>{
    expectDeferred({
        enemy:{...enemy,item:'Quick Claw'}
    },'enemy:unknown-order-activation');
});

check('Unknown Unburden state',()=>{
    expectDeferred({
        enemy:{...enemy,ability:'Unburden'}
    },'enemy:unknown-unburden');
});

check('Active Unburden state',()=>{
    expectOrder({
        enemy:{...enemy,ability:'Unburden'},
        enemyObserved:{
            volatileEffects:{
                unburden:{active:true}
            }
        }
    },0);
});

function build(id,item,probability=0.5){
    return {
        candidateId:id,
        probability,
        config:{...enemy,item}
    };
}

check('Multiple resolved candidates',()=>{
    const r=evaluateCandidateOrders({
        ...defaults,
        builds:[
            build('normal',''),
            build('scarf','Choice Scarf')
        ]
    });

    assert.equal(r.ready,true);
    assert.equal(r.evaluatedCount,2);

    assert.deepEqual(
        r.results.map(
            x=>x.prediction.firstChance
        ),
        [1,0]
    );
});

check('One unresolved candidate defers whole observation',()=>{
    const r=evaluateCandidateOrders({
        ...defaults,
        builds:[
            build('normal',''),
            build('claw','Quick Claw')
        ]
    });

    assert.equal(r.ready,false);
    assert.equal(r.unresolvedCount,1);
});

check('Zero mass candidate is ignored',()=>{
    const r=evaluateCandidateOrders({
        ...defaults,
        builds:[
            build('normal','',1),
            build('claw','Quick Claw',0)
        ]
    });

    assert.equal(r.ready,true);
    assert.equal(r.evaluatedCount,1);
});

check('Duplicate candidate rejected',()=>{
    assert.throws(()=>evaluateCandidateOrders({
        ...defaults,
        builds:[
            build('same',''),
            build('same','Choice Scarf')
        ]
    }));
});

check('Invalid probability rejected',()=>{
    assert.throws(()=>evaluateCandidateOrders({
        ...defaults,
        builds:[build('normal','',-1)]
    }));
});

check('Zero total mass rejected',()=>{
    assert.throws(()=>evaluateCandidateOrders({
        ...defaults,
        builds:[build('normal','',0)]
    }));
});

check('Input immutability',()=>{
    const before=structuredClone(defaults);

    evaluate();

    assert.deepEqual(defaults,before);
});

console.log('Candidate context scenarios:',count);
console.log('GEN4 CANDIDATE ORDER CONTEXT: PASS');
