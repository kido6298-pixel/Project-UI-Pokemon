'use strict';

const assert=require('node:assert/strict');

const {
    getAppliedEvidenceCount,
    hasAppliedEvidence
}=require('../src/posterior_evidence_guard');

const {
    LiveEnemyInference
}=require('../src/live_enemy_inference');

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

for(const [name,belief,expected] of [
    ['Missing belief',null,0],
    ['No evidence',{evidenceCount:0},0],
    ['Legacy evidence',{evidenceCount:2},2],
    ['All deferred',{
        evidenceCount:3,
        deferredCount:3
    },0],
    ['All contradictory',{
        evidenceCount:3,
        contradictions:3
    },0],
    ['Deferred and contradictory only',{
        evidenceCount:3,
        deferredCount:2,
        contradictions:1
    },0],
    ['Applied and deferred',{
        evidenceCount:3,
        deferredCount:2
    },1],
    ['Applied and contradictory',{
        evidenceCount:3,
        contradictions:2
    },1],
    ['Mixed evidence',{
        evidenceCount:7,
        deferredCount:2,
        contradictions:1
    },4],
    ['Negative count',{
        evidenceCount:-1
    },0],
    ['Fractional count',{
        evidenceCount:1.5
    },0],
    ['Invalid deferred count',{
        evidenceCount:2,
        deferredCount:-1
    },0],
    ['Invalid contradiction count',{
        evidenceCount:2,
        contradictions:NaN
    },0],
    ['Excess rejected evidence',{
        evidenceCount:2,
        deferredCount:2,
        contradictions:1
    },0],
    ['Inconsistent deferred details',{
        evidenceCount:3,
        deferredCount:1,
        deferredDetails:[]
    },0],
    ['Inconsistent contradiction details',{
        evidenceCount:3,
        contradictions:1,
        contradictionDetails:[]
    },0]
]){
    check(name,()=>{
        assert.equal(
            getAppliedEvidenceCount(belief),
            expected
        );

        assert.equal(
            hasAppliedEvidence(belief),
            expected>0
        );
    });
}

check('Real deferred belief cannot authorize posterior',()=>{
    const live=new LiveEnemyInference('p1',{
        orderMechanics:'gen4-observed'
    });

    const own='p1a: Garchomp';
    const enemy='p2a: Zapdos';

    live.updateRequest({
        side:{
            pokemon:[{
                ident:'p1: Garchomp',
                details:'Garchomp, L50',
                condition:'184/184',
                stats:{
                    atk:182,def:115,
                    spa:90,spd:105,spe:169
                },
                ability:'sandveil',
                item:''
            }]
        }
    });

    for(const line of [
        '|switch|'+own+'|Garchomp, L50|184/184',
        '|switch|'+enemy+'|Zapdos, L50|100/100',
        '|turn|1',
        '|move|'+own+'|Dragon Claw|'+enemy,
        '|move|'+enemy+'|Thunderbolt|'+own,
        '|turn|2'
    ]){
        live.observe(line);
    }

    const belief=live.belief.get(enemy);

    assert.equal(belief.evidenceCount,1);
    assert.equal(belief.deferredCount,1);
    assert.equal(getAppliedEvidenceCount(belief),0);
    assert.equal(hasAppliedEvidence(belief),false);
    assert.equal(live.stats.errors,0);
});

check('Input immutability',()=>{
    const belief={
        evidenceCount:5,
        deferredCount:2,
        contradictions:1
    };

    const before=structuredClone(belief);

    getAppliedEvidenceCount(belief);
    hasAppliedEvidence(belief);

    assert.deepEqual(belief,before);
});

console.log('Posterior guard scenarios:',count);
console.log('POSTERIOR EVIDENCE GUARD: PASS');
