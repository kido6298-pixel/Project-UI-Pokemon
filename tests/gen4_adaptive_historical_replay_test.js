'use strict';

const assert=require('node:assert/strict');

const {
    EnemyBelief
}=require('../src/enemy_belief');

const {
    AdaptiveItemBelief
}=require('../src/gen4_adaptive_item_belief');

let checks=0;

function check(name,fn){
    fn();
    checks++;
    console.log(name+': PASS');
}

function fixture({
    item='Leftovers',
    ability='Blaze',
    maxCandidates=20000
}={}){
    const belief=new AdaptiveItemBelief({
        maxCandidates,
        maxStage:0
    });

    belief.update('enemy',{
        species:'Infernape',
        level:50,
        hp:{percent:100},
        item,
        ability,
        status:'',
        boosts:{},
        moves:['Flamethrower']
    });

    return belief;
}

function add(
    belief,
    type='damage',
    mechanics='gen4-historical',
    eventId='e1',
    coverage=true
){
    return belief.addEvidence(
        'enemy',
        type,
        {
            mechanics,
            enemyMove:'Flamethrower',
            ownMove:'Body Slam',
            completeContext:true,
            candidateCoverageConfirmed:coverage
        },
        eventId
    );
}

function probabilities(belief){
    return belief.get('enemy').builds
        .map(b=>[
            b.candidateId,
            b.probability
        ])
        .sort((a,b)=>a[0].localeCompare(b[0]));
}

function probe(fn){
    const original=
        EnemyBelief.prototype.evaluateEvidence;

    const calls=[];

    EnemyBelief.prototype.evaluateEvidence=
        function(evidence,builds){
            calls.push({
                type:evidence.type,
                options:structuredClone(
                    evidence.options
                ),
                ids:builds.map(
                    b=>b.candidateId
                )
            });

            return {
                deferred:true,
                contradiction:false,
                reason:'adaptive-test-probe',
                unresolvedCount:builds.length,
                builds
            };
        };

    try {
        fn(calls);
    } finally {
        EnemyBelief.prototype.evaluateEvidence=
            original;
    }
}

function reason(belief){
    return belief.get('enemy')
        .deferredDetails[0]?.reason;
}

check('A1: Historical received damage reaches formal replay',()=>{
    probe(calls=>{
        const belief=fixture();

        assert.equal(add(belief),true);

        assert.equal(calls.length,1);

        assert.equal(
            calls[0].type,
            'damage'
        );

        assert.equal(
            calls[0].options.mechanics,
            'gen4-historical'
        );

        assert.equal(
            reason(belief),
            'adaptive-test-probe'
        );
    });
});

check('A2: Historical dealt damage reaches formal replay',()=>{
    probe(calls=>{
        const belief=fixture();

        add(belief,'dealtDamage');

        assert.equal(calls.length,1);

        assert.equal(
            calls[0].type,
            'dealtDamage'
        );
    });
});

check('A3: Caller coverage is never promoted',()=>{
    probe(calls=>{
        const belief=fixture();

        add(
            belief,
            'damage',
            'gen4-historical',
            'e1',
            false
        );

        assert.equal(calls.length,1);

        assert.equal(
            calls[0].options
                .candidateCoverageConfirmed,
            false
        );
    });
});

check('A4: Historical diagnostic expansion disabled',()=>{
    probe(calls=>{
        const belief=fixture();

        add(belief);

        const result=belief.get('enemy');

        assert.equal(calls.length,1);

        assert.equal(
            result.itemExploration
                .historicalDiagnosticEnabled,
            false
        );

        assert.equal(
            result.itemExploration
                .historicalEvidenceCount,
            1
        );

        assert.ok(
            result.itemExploration.attempts.every(
                a=>a.contradictions===null &&
                   a.deferredCount===null
            )
        );
    });
});

check('A5: Deferred evidence preserves probabilities',()=>{
    probe(()=>{
        const belief=fixture();

        const before=probabilities(belief);

        add(belief);

        assert.deepEqual(
            probabilities(belief),
            before
        );
    });
});

check('A6: Legacy damage remains unsupported',()=>{
    probe(calls=>{
        const belief=fixture();

        add(belief,'damage','legacy');

        assert.equal(calls.length,0);

        assert.equal(
            reason(belief),
            'unsupported-adaptive-evidence'
        );
    });
});

check('A7: Legacy order remains unsupported',()=>{
    probe(calls=>{
        const belief=fixture();

        add(belief,'order','legacy');

        assert.equal(calls.length,0);

        assert.equal(
            reason(belief),
            'unsupported-adaptive-evidence'
        );
    });
});

check('A8: Observed damage route remains available',()=>{
    probe(calls=>{
        const belief=fixture();

        add(
            belief,
            'damage',
            'gen4-observed'
        );

        assert.ok(calls.length>=1);

        assert.ok(calls.every(
            c=>c.options.mechanics==='gen4-observed'
        ));
    });
});

check('A9: Historical evidence duplication rejected',()=>{
    probe(()=>{
        const belief=fixture();

        assert.equal(add(belief),true);
        assert.equal(add(belief),false);

        assert.equal(
            belief.get('enemy').evidenceCount,
            1
        );
    });
});

check('A10: Missing candidate baseline fails closed',()=>{
    probe(calls=>{
        const belief=fixture();

        add(belief);

        const record=
            belief.records.get('enemy');

        delete record.evidence[0]
            .historicalCandidateIds;

        belief.update('enemy',{});

        assert.equal(calls.length,1);

        assert.equal(
            reason(belief),
            'historical-candidate-baseline-missing'
        );
    });
});

check('A11: Candidate baseline mismatch fails closed',()=>{
    probe(calls=>{
        const belief=fixture();

        add(belief);

        const record=
            belief.records.get('enemy');

        record.evidence[0]
            .historicalCandidateIds=[
                'unavailable-candidate'
            ];

        belief.update('enemy',{});

        assert.equal(calls.length,1);

        assert.equal(
            reason(belief),
            'historical-candidate-set-changed'
        );
    });
});

check('A12: Item transition is not silently replayed',()=>{
    probe(calls=>{
        const belief=fixture();

        add(belief);

        const before=calls.length;

        belief.update('enemy',{
            item:''
        });

        assert.equal(
            calls.length,
            before
        );

        assert.equal(
            belief.get('enemy').deferredCount,
            1
        );

        assert.equal(
            belief.get('enemy')
                .itemExploration.historyUnsafe,
            true
        );
    });
});

check('A13: Ability transition is not silently replayed',()=>{
    probe(calls=>{
        const belief=fixture();

        add(belief);

        const before=calls.length;

        belief.update('enemy',{
            ability:'Levitate'
        });

        assert.equal(
            calls.length,
            before
        );

        assert.equal(
            belief.get('enemy').deferredCount,
            1
        );

        assert.equal(
            belief.get('enemy')
                .itemExploration.historyUnsafe,
            true
        );
    });
});

check('A14: Candidate budget blocks formal evaluation',()=>{
    probe(calls=>{
        const belief=fixture({
            maxCandidates:1
        });

        add(belief);

        assert.equal(calls.length,0);

        assert.equal(
            belief.get('enemy')
                .itemExploration.budgetExceeded,
            true
        );

        assert.equal(
            belief.get('enemy').deferredCount,
            1
        );
    });
});

check('A15: Historical evidence metadata isolated',()=>{
    probe(()=>{
        const belief=fixture();

        add(belief);

        const result=belief.get('enemy');

        result.itemExploration
            .historicalEvidenceCount=999;

        assert.equal(
            belief.get('enemy')
                .itemExploration
                .historicalEvidenceCount,
            1
        );
    });
});

check('A16: Historical replay deterministic',()=>{
    probe(()=>{
        const belief=fixture();

        add(belief);

        const first=belief.update('enemy',{});
        const second=belief.update('enemy',{});

        assert.deepEqual(first,second);
    });
});

assert.equal(checks,16);

console.log('\nAdaptive historical checks:',checks);
console.log('ADAPTIVE HISTORICAL REPLAY: PASS');
