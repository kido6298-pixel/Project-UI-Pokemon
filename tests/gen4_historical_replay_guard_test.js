'use strict';

const assert=require('node:assert/strict');

const {
    EnemyBelief
}=require('../src/enemy_belief');

let checks=0;

function check(name,fn){
    fn();
    checks++;
    console.log(name+': PASS');
}

function build(id,probability){
    return {
        candidateId:id,
        name:id,
        maxHP:200,
        probability,
        config:{
            species:'Infernape',
            level:50,
            curHP:200,
            item:'',
            ability:'Blaze',
            status:'',
            boosts:{}
        }
    };
}

function fixture(){
    let candidates=['A','B'];
    let probabilities=null;
    let evaluations=0;

    class ProbeBelief extends EnemyBelief {
        evaluateEvidence(evidence,builds){
            evaluations++;

            const weights=builds.map(
                b=>b.probability*
                    (b.candidateId==='A'?3:1)
            );

            const total=weights.reduce(
                (a,b)=>a+b,0
            );

            return {
                builds:builds.map((b,i)=>({
                    ...b,
                    probability:weights[i]/total
                }))
            };
        }
    }

    const belief=new ProbeBelief({
        buildEstimator:()=>candidates.map(
            (id,i)=>build(
                id,
                probabilities
                    ? probabilities[i]
                    : 1/candidates.length
            )
        )
    });

    const observed={
        species:'Infernape',
        hp:{percent:100},
        status:'',
        boosts:{},
        item:null,
        ability:'Blaze'
    };

    belief.update('enemy',observed);

    return {
        belief,

        setCandidates(ids,weights=null){
            candidates=ids;
            probabilities=weights;
        },

        update(){
            return belief.update('enemy',observed);
        },

        add(type='damage',mechanics='gen4-historical',
            eventId='e1'){
            return belief.addEvidence(
                'enemy',
                type,
                {mechanics},
                eventId
            );
        },

        result(){
            return belief.get('enemy');
        },

        evaluations(){
            return evaluations;
        }
    };
}

function probability(result,id){
    return result.builds.find(
        b=>b.candidateId===id
    ).probability;
}

function deferred(result,reason){
    assert.equal(result.deferredCount,1);
    assert.equal(result.contradictions,0);

    assert.equal(
        result.deferredDetails[0].reason,
        reason
    );
}

check('R1: Initial historical evidence evaluated',()=>{
    const f=fixture();

    assert.equal(f.add(),true);

    assert.equal(f.evaluations(),1);
    assert.equal(f.result().deferredCount,0);
    assert.equal(probability(f.result(),'A'),0.75);
});

check('R2: Candidate removal deferred',()=>{
    const f=fixture();

    f.add();
    f.setCandidates(['B']);

    const result=f.update();

    deferred(result,'historical-candidate-set-changed');

    assert.equal(f.evaluations(),1);
    assert.equal(probability(result,'B'),1);
    assert.equal(result.evidenceCount,1);
});

check('R3: Candidate addition deferred',()=>{
    const f=fixture();

    f.add();
    f.setCandidates(['A','B','C']);

    const result=f.update();

    deferred(result,'historical-candidate-set-changed');

    assert.equal(f.evaluations(),1);

    for(const b of result.builds){
        assert.equal(b.probability,1/3);
    }
});

check('R4: Candidate replacement deferred',()=>{
    const f=fixture();

    f.add();
    f.setCandidates(['A','C']);

    const result=f.update();

    deferred(result,'historical-candidate-set-changed');

    assert.equal(
        result.deferredDetails[0].unresolvedCount,
        2
    );

    assert.equal(probability(result,'A'),0.5);
});

check('R5: Candidate order independent',()=>{
    const f=fixture();

    f.add();
    f.setCandidates(['B','A']);

    const result=f.update();

    assert.equal(result.deferredCount,0);
    assert.equal(f.evaluations(),2);
    assert.equal(probability(result,'A'),0.75);
});

check('R6: Probability changes allowed',()=>{
    const f=fixture();

    f.add();
    f.setCandidates(['A','B'],[0.2,0.8]);

    const result=f.update();

    assert.equal(result.deferredCount,0);

    assert.ok(
        Math.abs(
            probability(result,'A')-3/7
        )<1e-12
    );
});

check('R7: Dealt damage also guarded',()=>{
    const f=fixture();

    f.add('dealtDamage');
    f.setCandidates(['A','C']);

    deferred(
        f.update(),
        'historical-candidate-set-changed'
    );
});

check('R8: Legacy damage unchanged',()=>{
    const f=fixture();

    f.add('damage','legacy');
    f.setCandidates(['A','C']);

    const result=f.update();

    assert.equal(result.deferredCount,0);
    assert.equal(f.evaluations(),2);
    assert.equal(probability(result,'A'),0.75);
});

check('R9: Observed damage unchanged',()=>{
    const f=fixture();

    f.add('damage','gen4-observed');
    f.setCandidates(['A','C']);

    assert.equal(f.update().deferredCount,0);
    assert.equal(f.evaluations(),2);
});

check('R10: Missing baseline fails closed',()=>{
    const f=fixture();

    f.add();

    const record=f.belief.records.get('enemy');

    delete record.evidence[0].historicalCandidateIds;

    deferred(
        f.update(),
        'historical-candidate-baseline-missing'
    );

    assert.equal(f.evaluations(),1);
});

check('R11: Invalid baseline fails closed',()=>{
    const f=fixture();

    f.add();

    const record=f.belief.records.get('enemy');

    record.evidence[0].historicalCandidateIds=[
        'A','A'
    ];

    deferred(
        f.update(),
        'historical-candidate-baseline-missing'
    );
});

check('R12: Duplicate evidence remains rejected',()=>{
    const f=fixture();

    assert.equal(f.add(),true);
    assert.equal(f.add(),false);
    assert.equal(f.result().evidenceCount,1);
});

check('R13: Evidence baselines remain independent',()=>{
    const f=fixture();

    f.add('damage','gen4-historical','e1');

    f.setCandidates(['A','C']);
    f.update();

    f.add('damage','gen4-historical','e2');

    const result=f.result();

    assert.equal(result.evidenceCount,2);
    assert.equal(result.deferredCount,1);

    assert.equal(
        result.deferredDetails[0].eventId,
        'e1'
    );

    assert.equal(probability(result,'A'),0.75);
});

check('R14: Candidate set restoration permits replay',()=>{
    const f=fixture();

    f.add();

    f.setCandidates(['A','C']);
    f.update();

    f.setCandidates(['A','B']);

    const result=f.update();

    assert.equal(result.deferredCount,0);
    assert.equal(probability(result,'A'),0.75);
});

check('R15: Deferred evidence preserves earlier update',()=>{
    const f=fixture();

    f.add('damage','legacy','legacy1');
    f.add('damage','gen4-historical','history1');

    f.setCandidates(['A','C']);

    const result=f.update();

    assert.equal(result.deferredCount,1);
    assert.equal(result.evidenceCount,2);
    assert.equal(probability(result,'A'),0.75);
});

check('R16: Replay is deterministic',()=>{
    const f=fixture();

    f.add();

    f.setCandidates(['A','C']);

    const first=f.update();
    const second=f.update();

    assert.deepEqual(first,second);
});

assert.equal(checks,16);

console.log('\nReplay guard checks:',checks);
console.log('HISTORICAL REPLAY GUARD: PASS');
