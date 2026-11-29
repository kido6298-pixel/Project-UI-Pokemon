'use strict';

const assert=require('node:assert/strict');

const {
    updateHistoricalDamage:update
}=require('../src/gen4_historical_damage_inference');

const {
    createHistoricalSnapshot
}=require('../src/gen4_historical_damage_context');

const {
    predictObservedDamage
}=require('../src/gen4_observed_damage');

const {
    updateBuildsFromObservedDamage
}=require('../src/gen4_observed_damage_inference');

const {
    updateBuildsFromDealtDamage
}=require('../src/enemy_defense_inference');

const {
    displayHP,
    possibleHP
}=require('../src/hp_inference');

const {
    Pokemon,
    Generations
}=require('@smogon/calc');

const gen=Generations.get(4);

const own={
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    item:''
};

const config={
    species:'Infernape',
    level:50,
    nature:'Hardy',
    ability:'Blaze',
    item:'',
    status:'',
    boosts:{},
    evs:{spa:252}
};

const maxHP=new Pokemon(
    gen,config.species,config
).maxHP();

const builds=[
    {
        candidateId:'normal',
        probability:0.5,
        maxHP,
        config:{...config}
    },
    {
        candidateId:'orb',
        probability:0.5,
        maxHP,
        config:{...config,item:'Life Orb'}
    }
];

const effects={
    embargo:false,
    gastroacid:false
};

const fieldContext={
    weather:'',
    reflect:false,
    lightScreen:false,
    gravity:false,
    trickRoom:false
};

const snapshot=createHistoricalSnapshot({
    hp:100,
    item:null,
    ability:'Blaze',
    status:'',
    boosts:{}
});

const options={
    builds,
    own,
    snapshot,
    direction:'received',
    move:'Flamethrower',
    itemContinuityConfirmed:true,
    attackerEffects:effects,
    defenderEffects:effects,
    fieldContext,
    critical:false,
    completeContext:true,
    candidateCoverageConfirmed:true
};

function predict(attacker,defender,move){
    const r=predictObservedDamage({
        attacker,
        defender,
        move,
        attackerEffects:effects,
        defenderEffects:effects,
        fieldContext,
        critical:false,
        completeContext:true
    });

    assert.equal(r.ready,true);

    return r.prediction.rolls;
}

const normalRolls=predict(
    {...config,curHP:maxHP},
    own,
    'Flamethrower'
);

const damage=normalRolls[0];

const input={
    ...options,
    observedDamage:damage
};

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function close(a,b){
    assert.ok(
        Math.abs(a-b)<1e-10,
        `${a} != ${b}`
    );
}

function probabilities(result){
    return Object.fromEntries(
        result.builds.map(b=>[
            b.candidateId,b.probability
        ])
    );
}

check('Received damage inference',()=>{
    const r=update(input);

    assert.equal(r.deferred,false);
    assert.equal(r.contradiction,false);
    assert.equal(r.evaluations,2);

    assert.ok(
        probabilities(r).normal>
        probabilities(r).orb
    );
});

check('Exact full HP legacy equivalence',()=>{
    for(const observedDamage of normalRolls){
        const a=update({
            ...input,observedDamage
        });

        const b=updateBuildsFromObservedDamage({
            ...input,
            builds:builds.map(b=>({
                ...b,
                config:{
                    ...b.config,
                    curHP:maxHP
                }
            })),
            enemyMove:input.move,
            observedDamage
        });

        const pa=probabilities(a);
        const pb=probabilities(b);

        close(pa.normal,pb.normal);
        close(pa.orb,pb.orb);
    }
});

check('HP alternatives averaged',()=>{
    const percent=50;

    const r=update({
        ...input,
        snapshot:{...snapshot,hp:percent}
    });

    const starts=possibleHP(percent,maxHP);

    assert.equal(
        r.evaluations,starts.length*2
    );

    for(const d of r.diagnostics){
        close(
            d.matchRate,
            d.hpDiagnostics.reduce(
                (sum,h)=>sum+h.matchRate,0
            )/starts.length
        );
    }
});

check('Blaze threshold uncertainty',()=>{
    const threshold=Math.floor(maxHP/3);

    const r=update({
        ...input,
        builds:[{
            ...builds[0],
            probability:1
        }],
        snapshot:{
            ...snapshot,
            hp:{
                min:threshold,
                max:threshold+1
            }
        },
        hpMode:'range',
        observedDamage:predict(
            {...config,curHP:threshold},
            own,
            input.move
        ).at(-1)
    });

    assert.equal(r.deferred,false);
    assert.equal(r.evaluations,2);

    const rates=r.diagnostics[0].hpDiagnostics;

    assert.ok(rates[0].matchRate>0);
    assert.equal(rates[1].matchRate,0);
});

check('Historical item overrides current item',()=>{
    const r=update({
        ...input,
        snapshot:{
            ...snapshot,
            itemKnown:true,
            item:''
        }
    });

    close(probabilities(r).normal,0.5);
    close(probabilities(r).orb,0.5);
});

check('Unknown item continuity deferred',()=>{
    const r=update({
        ...input,
        itemContinuityConfirmed:false
    });

    assert.equal(r.deferred,true);
    assert.equal(r.evaluations,0);
});

check('Unknown HP deferred',()=>{
    const r=update({
        ...input,
        snapshot:{...snapshot,hp:null}
    });

    assert.equal(r.deferred,true);
    assert.deepEqual(r.builds,builds);
});

check('Unknown ability deferred',()=>{
    const r=update({
        ...input,
        snapshot:{
            ...snapshot,
            abilityKnown:false,
            ability:null
        }
    });

    assert.equal(r.deferred,true);
});

check('Coverage guard',()=>{
    const r=update({
        ...input,
        candidateCoverageConfirmed:false
    });

    assert.equal(r.deferred,true);
    assert.equal(r.evaluations,0);
});

check('Incomplete context guard',()=>{
    const r=update({
        ...input,
        completeContext:false
    });

    assert.equal(r.deferred,true);
});

check('Unknown critical guard',()=>{
    const r=update({
        ...input,
        critical:null
    });

    assert.equal(r.deferred,true);
    assert.deepEqual(r.builds,builds);
});

check('Evaluation budget guard',()=>{
    const r=update({
        ...input,
        maxEvaluations:1
    });

    assert.equal(r.deferred,true);
    assert.equal(
        r.reason,'damage-evaluation-limit'
    );
    assert.equal(r.evaluations,0);
    assert.deepEqual(r.builds,builds);
});

check('Contradiction preserves prior',()=>{
    const r=update({
        ...input,
        observedDamage:9999
    });

    assert.equal(r.contradiction,true);
    assert.deepEqual(r.builds,builds);
});

check('Strict contradiction preserves prior',()=>{
    const r=update({
        ...input,
        observedDamage:9999,
        reliability:1
    });

    assert.equal(r.contradiction,true);
    assert.deepEqual(r.builds,builds);
});

check('Zero reliability deferred',()=>{
    const r=update({
        ...input,
        reliability:0
    });

    assert.equal(r.deferred,true);
    assert.deepEqual(r.builds,builds);
});

check('Zero probability candidate skipped',()=>{
    const r=update({
        ...input,
        builds:[
            {...builds[0],probability:1},
            {...builds[1],probability:0}
        ]
    });

    assert.equal(r.evaluations,1);
    assert.equal(probabilities(r).orb,0);
});

const dealtRolls=predict(
    own,
    {...config,curHP:maxHP},
    'Earthquake'
);

const dealtDamage=dealtRolls.find(
    d=>d>0&&d<maxHP
);

assert.ok(dealtDamage);

const dealtInput={
    ...options,
    direction:'dealt',
    move:'Earthquake',
    before:100,
    after:displayHP(
        maxHP-dealtDamage,maxHP
    )
};

check('Dealt damage inference',()=>{
    const r=update(dealtInput);

    assert.equal(r.deferred,false);
    assert.equal(r.contradiction,false);
    assert.equal(r.evaluations,2);
});

check('Dealt damage legacy equivalence',()=>{
    const a=update(dealtInput);

    const b=updateBuildsFromDealtDamage({
        builds,
        own,
        ownMove:dealtInput.move,
        before:dealtInput.before,
        after:dealtInput.after
    });

    for(const d of a.diagnostics){
        const old=b.builds.find(
            x=>x.candidateId===d.candidateId
        );

        close(d.matchRate,old.matchRate);
    }
});

check('Dealt damage uncertain starting HP',()=>{
    const before=90;
    const starts=possibleHP(before,maxHP);

    const r=update({
        ...dealtInput,
        before,
        after:Math.max(
            1,
            displayHP(
                Math.max(0,starts[0]-dealtDamage),
                maxHP
            )
        ),
        snapshot:{...snapshot,hp:before}
    });

    assert.equal(r.deferred,false);
    assert.equal(
        r.evaluations,starts.length*2
    );
});

check('Dealt historical HP mismatch',()=>{
    const r=update({
        ...dealtInput,
        snapshot:{...snapshot,hp:90}
    });

    assert.equal(r.deferred,true);
    assert.equal(
        r.reason,'historical-hp-mismatch'
    );
});

check('Dealt KO excluded',()=>{
    assert.throws(()=>update({
        ...dealtInput,
        after:0
    }));
});

check('Invalid observations rejected',()=>{
    assert.throws(()=>update({
        ...input,
        observedDamage:-1
    }));

    assert.throws(()=>update({
        ...input,
        reliability:2
    }));

    assert.throws(()=>update({
        ...input,
        builds:[builds[0],builds[0]]
    }));
});

check('Input immutability',()=>{
    const before=structuredClone(input);
    const r=update(input);

    r.builds[0].config.item='Invalid';

    assert.deepEqual(input,before);
});

check('Probability normalization',()=>{
    const r=update(input);

    close(
        r.builds.reduce(
            (sum,b)=>sum+b.probability,0
        ),1
    );
});

console.log('Historical inference scenarios:',count);
console.log('GEN4 HISTORICAL DAMAGE INFERENCE: PASS');


const {EnemyBelief}=require('../src/enemy_belief');

let integrationCount=0;

function integration(name,fn){
    fn();
    integrationCount++;
    console.log(name+': PASS');
}

function fixture(){
    const belief=new EnemyBelief({
        buildEstimator:()=>structuredClone(builds)
    });

    belief.update('enemy',{
        species:'Infernape',
        hp:100,
        item:null,
        ability:'Blaze',
        status:'',
        boosts:{},
        moves:['Flamethrower']
    });

    return belief;
}

const receivedOptions={
    ...input,
    mechanics:'gen4-historical',
    enemyMove:input.move
};

const dealtOptions={
    ...dealtInput,
    mechanics:'gen4-historical',
    ownMove:dealtInput.move
};

function compare(actual,expected){
    const a=probabilities(actual);
    const b=probabilities(expected);

    for(const id of Object.keys(b)){
        close(a[id],b[id]);
    }
}

integration('Historical received route',()=>{
    const b=fixture();

    const expected=update({
        ...input,
        builds:b.get('enemy').builds
    });

    assert.equal(
        b.addEvidence(
            'enemy','damage',receivedOptions,'r1'
        ),true
    );

    const result=b.get('enemy');

    assert.equal(result.evidenceCount,1);
    assert.equal(result.deferredCount,0);
    assert.equal(result.contradictions,0);

    compare(result,expected);
});

integration('Historical dealt route',()=>{
    const b=fixture();

    const expected=update({
        ...dealtInput,
        builds:b.get('enemy').builds
    });

    b.addEvidence(
        'enemy','dealtDamage',dealtOptions,'d1'
    );

    const result=b.get('enemy');

    assert.equal(result.deferredCount,0);
    assert.equal(result.contradictions,0);

    compare(result,expected);
});

integration('Combined received and dealt evidence',()=>{
    const b=fixture();

    b.addEvidence(
        'enemy','damage',receivedOptions,'r1'
    );

    const expected=update({
        ...dealtInput,
        builds:b.get('enemy').builds
    });

    b.addEvidence(
        'enemy','dealtDamage',dealtOptions,'d1'
    );

    const result=b.get('enemy');

    assert.equal(result.evidenceCount,2);
    assert.equal(result.deferredCount,0);
    assert.equal(result.contradictions,0);

    compare(result,expected);
});

integration('Historical HP replay',()=>{
    const b=fixture();

    b.addEvidence(
        'enemy','damage',receivedOptions,'r1'
    );

    const before=b.get('enemy');

    b.update('enemy',{hp:20});

    const after=b.get('enemy');

    compare(after,before);
    assert.equal(after.observed.hp,20);
});

integration('Known historical item preserved',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...receivedOptions,
        snapshot:{
            ...snapshot,
            itemKnown:true,
            item:''
        },
        itemContinuityConfirmed:false
    },'r1');

    const before=b.get('enemy');

    b.update('enemy',{item:'Life Orb'});

    const after=b.get('enemy');

    assert.equal(after.deferredCount,0);
    assert.equal(after.contradictions,0);

    compare(after,before);
});

integration('Unknown historical item deferred',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...receivedOptions,
        itemContinuityConfirmed:false
    },'r1');

    assert.equal(b.get('enemy').deferredCount,1);

    b.update('enemy',{item:'Life Orb'});

    assert.equal(b.get('enemy').deferredCount,1);
});

integration('Unknown historical ability deferred',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...receivedOptions,
        snapshot:{
            ...snapshot,
            abilityKnown:false,
            ability:null
        },
        abilityContinuityConfirmed:false
    },'r1');

    assert.equal(b.get('enemy').deferredCount,1);
});

integration('Missing snapshot deferred',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...receivedOptions,
        snapshot:null
    },'r1');

    assert.equal(b.get('enemy').deferredCount,1);
});

integration('Coverage guard preserved',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...receivedOptions,
        candidateCoverageConfirmed:false
    },'r1');

    const result=b.get('enemy');

    assert.equal(result.deferredCount,1);
    assert.equal(result.contradictions,0);
});

integration('Budget guard preserved',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...receivedOptions,
        maxEvaluations:1
    },'r1');

    const result=b.get('enemy');

    assert.equal(result.deferredCount,1);

    assert.equal(
        result.deferredDetails[0].reason,
        'damage-evaluation-limit'
    );
});

integration('Contradiction preserves probabilities',()=>{
    const b=fixture();
    const before=b.get('enemy');

    b.addEvidence('enemy','damage',{
        ...receivedOptions,
        observedDamage:9999
    },'r1');

    const after=b.get('enemy');

    assert.equal(after.contradictions,1);

    compare(after,before);
});

integration('Zero reliability never contradicts',()=>{
    const b=fixture();

    b.addEvidence('enemy','damage',{
        ...receivedOptions,
        reliability:0,
        observedDamage:9999
    },'r1');

    const result=b.get('enemy');

    assert.equal(result.deferredCount,1);
    assert.equal(result.contradictions,0);
});

integration('Duplicate evidence rejected',()=>{
    const b=fixture();

    b.addEvidence(
        'enemy','damage',receivedOptions,'r1'
    );

    const before=b.get('enemy');

    assert.equal(
        b.addEvidence(
            'enemy','damage',receivedOptions,'r1'
        ),false
    );

    assert.deepEqual(b.get('enemy'),before);
});

integration('Historical snapshot immutable',()=>{
    const b=fixture();
    const supplied=structuredClone(receivedOptions);

    b.addEvidence('enemy','damage',supplied,'r1');

    const before=b.get('enemy');

    supplied.snapshot.hp=1;
    supplied.snapshot.item='Invalid';
    supplied.critical=true;

    b.update('enemy',{hp:100});

    compare(b.get('enemy'),before);
});

integration('Invalid evidence transaction rollback',()=>{
    const b=fixture();
    const before=b.get('enemy');

    assert.throws(()=>b.addEvidence(
        'enemy','damage',{
            ...receivedOptions,
            observedDamage:-1
        },'invalid'
    ));

    assert.deepEqual(b.get('enemy'),before);
});

console.log(
    'Historical belief integration scenarios:',
    integrationCount
);

console.log('GEN4 HISTORICAL DAMAGE BELIEF: PASS');

// BI-006E-7E-2-A: Historical preprocessing isolation
(function historicalPreprocessingIsolation(){
    const assert = require('node:assert/strict');

    const {
        EnemyBelief
    } = require('../src/enemy_belief');

    const {
        createHistoricalSnapshot
    } = require('../src/gen4_historical_damage_context');

    const {
        updateHistoricalDamage
    } = require('../src/gen4_historical_damage_inference');

    const {
        predictObservedDamage
    } = require('../src/gen4_observed_damage');

    const {
        Pokemon,
        Generations
    } = require('@smogon/calc');

    const gen = Generations.get(4);

    const own = {
        species:'Snorlax',
        level:50,
        nature:'Hardy',
        ability:'Immunity',
        item:''
    };

    const config = {
        species:'Infernape',
        level:50,
        nature:'Hardy',
        ability:'Blaze',
        item:'',
        status:'',
        boosts:{},
        evs:{spa:252}
    };

    const maxHP = new Pokemon(
        gen, config.species, config
    ).maxHP();

    const builds = [
        {
            candidateId:'normal',
            probability:0.5,
            maxHP,
            config:{...config,curHP:maxHP}
        },
        {
            candidateId:'orb',
            probability:0.5,
            maxHP,
            config:{
                ...config,
                curHP:maxHP,
                item:'Life Orb'
            }
        }
    ];

    const observed = {
        species:'Infernape',
        hp:100,
        item:null,
        ability:'Blaze',
        status:'',
        boosts:{},
        moves:['Flamethrower']
    };

    const snapshot = createHistoricalSnapshot(
        observed
    );

    const effects = {
        embargo:false,
        gastroacid:false
    };

    const fieldContext = {
        weather:'',
        reflect:false,
        lightScreen:false,
        gravity:false,
        trickRoom:false
    };

    const prediction = predictObservedDamage({
        attacker:builds[0].config,
        defender:own,
        move:'Flamethrower',
        attackerEffects:effects,
        defenderEffects:effects,
        fieldContext,
        critical:false,
        completeContext:true
    });

    assert.equal(prediction.ready,true);

    const options = {
        mechanics:'gen4-historical',
        direction:'received',
        move:'Flamethrower',
        enemyMove:'Flamethrower',
        observedDamage:
            prediction.prediction.rolls[0],
        own,
        snapshot,
        itemContinuityConfirmed:true,
        abilityContinuityConfirmed:false,
        attackerEffects:effects,
        defenderEffects:effects,
        fieldContext,
        critical:false,
        completeContext:true,
        candidateCoverageConfirmed:true
    };

    function fixture(patch={}){
        const belief = new EnemyBelief({
            buildEstimator:() =>
                structuredClone(builds)
        });

        belief.update('enemy',{
            ...observed,
            ...patch
        });

        return belief;
    }

    function compare(actual,expected){
        const probabilities = new Map(
            actual.builds.map(b=>[
                b.candidateId,
                b.probability
            ])
        );

        assert.equal(
            probabilities.size,
            expected.builds.length
        );

        for(const b of expected.builds){
            assert.ok(
                probabilities.has(b.candidateId)
            );

            assert.ok(
                Math.abs(
                    probabilities.get(b.candidateId) -
                    b.probability
                ) < 1e-10
            );
        }
    }

    const direct = updateHistoricalDamage({
        ...options,
        builds
    });

    assert.equal(direct.deferred,false);
    assert.equal(direct.contradiction,false);

    // Synthetic inconsistent observation:
    // candidate identity must survive preprocessing.

    const belief = fixture({item:''});

    belief.addEvidence(
        'enemy','damage',options,'isolation'
    );

    const result = belief.get('enemy');

    assert.equal(result.deferredCount,0);
    assert.equal(result.contradictions,0);

    compare(result,direct);

    assert.equal(
        result.builds.find(
            b=>b.candidateId==='orb'
        ).config.item,
        'Life Orb'
    );

    console.log(
        'Historical preprocessing isolation: PASS'
    );

    // Unconfirmed continuity must still defer.

    const unknown = fixture({item:''});

    unknown.addEvidence(
        'enemy',
        'damage',
        {
            ...options,
            itemContinuityConfirmed:false
        },
        'unknown-continuity'
    );

    const deferred = unknown.get('enemy');

    assert.equal(deferred.deferredCount,1);
    assert.equal(deferred.contradictions,0);

    compare(deferred,{builds});

    console.log(
        'Historical continuity guard: PASS'
    );

    // Explicit historical item remains authoritative.

    const explicit = fixture({item:'Life Orb'});

    explicit.addEvidence(
        'enemy',
        'damage',
        {
            ...options,
            snapshot:{
                ...snapshot,
                itemKnown:true,
                item:''
            },
            itemContinuityConfirmed:false
        },
        'explicit-history'
    );

    const explicitResult = explicit.get('enemy');

    assert.equal(explicitResult.deferredCount,0);
    assert.equal(explicitResult.contradictions,0);

    compare(explicitResult,{builds});

    console.log(
        'Explicit historical item: PASS'
    );

    console.log('BI-006E-7E-2-A REGRESSION: PASS');
})();
