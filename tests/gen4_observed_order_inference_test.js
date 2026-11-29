'use strict';

const assert=require('node:assert/strict');

const {
    updateBuildsFromObservedOrder
}=require('../src/gen4_observed_order_inference');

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

function build(id,item,probability=0.5){
    return {
        candidateId:id,
        probability,
        config:{...enemy,item}
    };
}

const builds=[
    build('normal',''),
    build('scarf','Choice Scarf')
];

const defaults={
    builds,
    own,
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
    completeEffectHistory:true,
    candidateCoverageConfirmed:true,
    ownFirst:true,
    reliability:0.98
};

let count=0;

function evaluate(options={}){
    return updateBuildsFromObservedOrder({
        ...defaults,
        ...options
    });
}

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function close(a,b){
    assert.ok(
        Math.abs(a-b)<1e-12,
        a+' != '+b
    );
}

function probabilities(result){
    return Object.fromEntries(
        result.builds.map(b=>[
            b.candidateId,b.probability
        ])
    );
}

function expectPosterior(result,normal,scarf){
    assert.equal(result.deferred,false);
    assert.equal(result.contradiction,false);

    const p=probabilities(result);

    close(p.normal,normal);
    close(p.scarf,scarf);
    close(p.normal+p.scarf,1);
}

check('Normal own first',()=>{
    expectPosterior(evaluate(),0.98,0.02);
});

check('Normal enemy first',()=>{
    expectPosterior(
        evaluate({ownFirst:false}),
        0.02,0.98
    );
});

check('Trick Room reverses evidence',()=>{
    expectPosterior(
        evaluate({trickRoom:true}),
        0.02,0.98
    );
});

check('Own priority is neutral',()=>{
    expectPosterior(
        evaluate({ownPriority:1}),
        0.5,0.5
    );
});

check('Enemy priority is neutral',()=>{
    expectPosterior(
        evaluate({
            enemyPriority:1,
            ownFirst:false
        }),
        0.5,0.5
    );
});

check('Enemy Tailwind is neutral',()=>{
    expectPosterior(
        evaluate({enemyTailwind:true}),
        0.5,0.5
    );
});

check('Embargo is neutral',()=>{
    expectPosterior(
        evaluate({
            enemyObserved:{
                volatileEffects:{
                    embargo:{active:true}
                }
            }
        }),
        0.5,0.5
    );
});

check('Unequal prior probabilities',()=>{
    const result=evaluate({
        builds:[
            build('normal','',0.8),
            build('scarf','Choice Scarf',0.2)
        ]
    });

    const total=0.8*0.98+0.2*0.02;

    expectPosterior(
        result,
        0.8*0.98/total,
        0.2*0.02/total
    );
});

check('Uninformative reliability',()=>{
    expectPosterior(
        evaluate({reliability:0.5}),
        0.5,0.5
    );
});

check('Unconfirmed coverage preserves prior',()=>{
    const result=evaluate({
        candidateCoverageConfirmed:false
    });

    assert.equal(result.deferred,true);
    assert.equal(result.contradiction,false);

    assert.equal(
        result.reason,
        'candidate-coverage-unconfirmed'
    );

    assert.deepEqual(result.builds,builds);
});

check('Coverage defaults to unconfirmed',()=>{
    const options=structuredClone(defaults);
    delete options.candidateCoverageConfirmed;

    const result=updateBuildsFromObservedOrder(
        options
    );

    assert.equal(result.deferred,true);
    assert.deepEqual(result.builds,builds);
});

check('Unknown Quick Claw preserves prior',()=>{
    const candidates=[
        build('normal',''),
        build('claw','Quick Claw')
    ];

    const result=evaluate({builds:candidates});

    assert.equal(result.deferred,true);
    assert.equal(result.contradiction,false);
    assert.equal(result.unresolvedCount,1);

    assert.deepEqual(
        result.builds,candidates
    );
});

check('Incomplete history preserves prior',()=>{
    const result=evaluate({
        completeEffectHistory:false
    });

    assert.equal(result.deferred,true);
    assert.deepEqual(result.builds,builds);
});

check('Zero mass unresolved candidate',()=>{
    const result=evaluate({
        builds:[
            build('normal','',1),
            build('claw','Quick Claw',0)
        ]
    });

    assert.equal(result.deferred,false);
    assert.equal(result.contradiction,false);

    close(
        probabilities(result).normal,
        1
    );

    close(
        probabilities(result).claw,
        0
    );
});

check('Strict contradiction preserves prior',()=>{
    const candidates=[
        build('normal','',1)
    ];

    const result=evaluate({
        builds:candidates,
        ownFirst:false,
        reliability:1
    });

    assert.equal(result.contradiction,true);
    assert.equal(result.deferred,false);
    assert.equal(result.evidence,0);

    assert.deepEqual(
        result.builds,candidates
    );
});

check('Strict evidence excludes incompatible candidate',()=>{
    expectPosterior(
        evaluate({reliability:1}),
        1,0
    );
});

check('Candidate-dependent weather suppression',()=>{
    const result=evaluate({
        own:{
            ...own,
            ability:'Swift Swim',
            nature:'Brave',
            evs:{}
        },
        ownObserved:{
            ability:'Swift Swim',
            item:'',
            volatileEffects:{}
        },
        weather:'RainDance',
        builds:[
            {
                candidateId:'rain',
                probability:0.5,
                config:{...enemy}
            },
            {
                candidateId:'airlock',
                probability:0.5,
                config:{
                    ...enemy,
                    ability:'Air Lock'
                }
            }
        ]
    });

    assert.equal(result.deferred,false);

    const p=probabilities(result);

    close(p.rain,0.98);
    close(p.airlock,0.02);
});

check('Diagnostics preserve prior',()=>{
    const result=evaluate();

    const normal=result.diagnostics.find(
        r=>r.candidateId==='normal'
    );

    close(normal.previousProbability,0.5);
    close(normal.predictedOwnFirst,1);
    close(normal.likelihood,0.98);
});

check('Invalid reliability rejected',()=>{
    for(const reliability of [
        -1,0.49,1.01,NaN
    ]){
        assert.throws(
            ()=>evaluate({reliability})
        );
    }
});

check('Invalid observed order rejected',()=>{
    assert.throws(
        ()=>evaluate({ownFirst:null})
    );
});

check('Input immutability',()=>{
    const before=structuredClone(defaults);

    const result=evaluate();

    result.builds[0].config.item='modified';

    assert.deepEqual(defaults,before);
});

console.log('Observed order inference scenarios:',count);
console.log('GEN4 OBSERVED ORDER INFERENCE: PASS');
