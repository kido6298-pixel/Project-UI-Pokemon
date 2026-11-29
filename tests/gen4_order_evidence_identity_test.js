'use strict';

const assert=require('node:assert/strict');

const {
    getOrderEvidenceSignature
}=require('../src/gen4_order_evidence_identity');

const {
    EnemyBelief
}=require('../src/enemy_belief');

const own={
    species:'Garchomp',
    level:50,
    nature:'Jolly',
    evs:{atk:252,spe:252},
    ability:'Sand Veil',
    item:''
};

const builds=['','Choice Scarf'].map(
    (item,index)=>({
        candidateId:index===0?'normal':'scarf',
        probability:0.5,
        maxHP:165,
        config:{
            species:'Zapdos',
            level:50,
            nature:'Timid',
            evs:{spa:252,spe:252},
            ability:'Pressure',
            item
        }
    })
);

const options={
    mechanics:'gen4-observed',
    own,
    ownObserved:{
        ability:'Sand Veil',
        item:'',
        volatileEffects:{}
    },
    enemyObserved:{
        ability:'Pressure',
        item:null,
        volatileEffects:{}
    },
    turn:1,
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

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function signature(o=options,b=builds){
    return getOrderEvidenceSignature(o,b);
}

check('Different turns share condition',()=>{
    assert.equal(
        signature(),
        signature({...options,turn:2})
    );
});

check('Probability changes preserve identity',()=>{
    assert.equal(
        signature(),
        signature(options,[
            {...builds[1],probability:0.02},
            {...builds[0],probability:0.98}
        ])
    );
});

check('Ordinary HP changes preserve identity',()=>{
    const changed=structuredClone(builds);
    changed[0].config.curHP=50;

    assert.equal(
        signature(),
        signature(options,changed)
    );
});

for(const [name,extra] of [
    ['Trick Room',{trickRoom:true}],
    ['Tailwind',{enemyTailwind:true}],
    ['Weather',{weather:'RainDance'}],
    ['Priority',{ownPriority:1}],
    ['Opposite result',{ownFirst:false}],
    ['Paralysis',{own:{...own,status:'par'}}],
    ['Speed boost',{
        own:{...own,boosts:{spe:1}}
    }],
    ['Embargo',{
        enemyObserved:{
            ...options.enemyObserved,
            volatileEffects:{
                embargo:{active:true}
            }
        }
    }]
]){
    check(name+' changes identity',()=>{
        assert.notEqual(
            signature(),
            signature({...options,...extra})
        );
    });
}

check('Candidate item changes identity',()=>{
    const changed=structuredClone(builds);
    changed[1].config.item='Leftovers';

    assert.notEqual(
        signature(),
        signature(options,changed)
    );
});

for(const flag of [
    'candidateCoverageConfirmed',
    'completeEffectHistory'
]){
    check(flag+' false has no identity',()=>{
        assert.equal(
            signature({...options,[flag]:false}),
            null
        );
    });
}

check('Current activation has no identity',()=>{
    assert.equal(signature({
        ...options,
        enemyObserved:{
            ...options.enemyObserved,
            lastOrderActivation:{
                item:'Quick Claw',
                observedTurn:1
            }
        }
    }),null);
});

function create(){
    const belief=new EnemyBelief({
        buildEstimator:()=>structuredClone(builds)
    });

    belief.update('enemy',{
        species:'Zapdos',
        ability:'Pressure',
        hp:100,
        status:'',
        boosts:{}
    });

    return belief;
}

function add(belief,turn,extra={}){
    return belief.addEvidence(
        'enemy','order',
        {...options,turn,...extra},
        'turn-'+turn
    );
}

function close(a,b){
    assert.ok(Math.abs(a-b)<1e-12);
}

check('Ten repeated observations preserve posterior',()=>{
    const belief=create();

    add(belief,1);

    const before=belief.get('enemy');

    close(before.builds[0].probability,0.98);

    for(let turn=2;turn<=10;turn++){
        add(belief,turn);
    }

    const after=belief.get('enemy');

    assert.deepEqual(after.builds,before.builds);
    assert.equal(after.evidenceCount,10);
    assert.equal(after.deferredCount,9);
    assert.equal(after.contradictions,0);

    assert.ok(after.deferredDetails.every(
        d=>d.reason==='repeated-order-condition'
    ));
});

check('Different condition remains applicable',()=>{
    const belief=create();

    add(belief,1);
    add(belief,2,{trickRoom:true});

    const result=belief.get('enemy');

    assert.equal(result.deferredCount,0);
    assert.equal(result.evidenceCount,2);

    for(const b of result.builds){
        close(b.probability,0.5);
    }
});

check('Deferred observation does not block valid evidence',()=>{
    const belief=create();

    add(belief,1,{
        candidateCoverageConfirmed:false
    });

    add(belief,2);

    const result=belief.get('enemy');

    assert.equal(result.deferredCount,1);
    assert.equal(result.contradictions,0);

    close(result.builds[0].probability,0.98);
});

check('Repeated condition survives state refresh',()=>{
    const belief=create();

    add(belief,1);
    add(belief,2);

    const before=belief.get('enemy');

    belief.update('enemy',{
        hp:60,
        status:'par',
        boosts:{spe:-2}
    });

    const after=belief.get('enemy');

    assert.equal(after.deferredCount,1);
    assert.equal(after.evidenceCount,2);

    for(let i=0;i<before.builds.length;i++){
        close(
            before.builds[i].probability,
            after.builds[i].probability
        );
    }
});

check('Input immutability',()=>{
    const before=structuredClone({options,builds});

    signature();

    assert.deepEqual({options,builds},before);
});

console.log('Order evidence identity scenarios:',count);
console.log('GEN4 ORDER EVIDENCE IDENTITY: PASS');
