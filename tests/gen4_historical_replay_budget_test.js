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

function observation(){
    return {
        species:'Infernape',
        level:50,
        hp:{percent:100},
        item:'Life Orb',
        ability:'Blaze',
        status:'',
        boosts:{},
        moves:[]
    };
}

function add(belief,id,cost,extra={}){
    return belief.addEvidence(
        'enemy',
        'damage',
        {
            mechanics:'gen4-historical',
            enemyMove:'Flamethrower',
            observedDamage:50,
            completeContext:true,
            candidateCoverageConfirmed:true,
            probeCost:cost,
            ...extra
        },
        id
    );
}

class ProbeBelief extends EnemyBelief {

    constructor(limit=10){

        super({
            maxHistoricalReplayEvaluations:limit
        });

        this.calls=[];

        this.update(
            'enemy',
            observation()
        );
    }

    evaluateEvidence(evidence,builds){

        const options=evidence.options;

        this.calls.push({
            id:evidence.eventId,
            limit:options.maxEvaluations
        });

        if(options.mechanics!=='gen4-historical'){
            return {
                deferred:true,
                contradiction:false,
                reason:'legacy-probe',
                builds
            };
        }

        if(options.probeCost>options.maxEvaluations){
            return {
                deferred:true,
                contradiction:false,
                reason:'damage-evaluation-limit',
                evaluations:0,
                builds
            };
        }

        return {
            deferred:options.probeDeferred===true,
            contradiction:options.probeContradiction===true,
            reason:options.probeDeferred
                ? 'probe-deferred'
                : null,
            evaluations:options.probeCost,
            builds
        };
    }
}

function info(belief){
    return belief.get('enemy')
        .historicalReplayBudget;
}

check('B1: Initial budget',()=>{

    const b=new ProbeBelief();

    assert.deepEqual(info(b),{
        limit:10,
        used:0,
        remaining:10,
        deferredCount:0
    });
});

check('B2: Single evidence consumption',()=>{

    const b=new ProbeBelief();

    add(b,'e1',4);

    assert.equal(info(b).used,4);
    assert.equal(info(b).remaining,6);
});

check('B3: Multiple evidence consumption',()=>{

    const b=new ProbeBelief();

    add(b,'e1',4);
    add(b,'e2',3);

    assert.equal(info(b).used,7);
    assert.equal(info(b).remaining,3);
});

check('B4: Exact budget accepted',()=>{

    const b=new ProbeBelief();

    add(b,'e1',4);
    add(b,'e2',6);

    assert.equal(info(b).used,10);
    assert.equal(info(b).remaining,0);
    assert.equal(b.get('enemy').deferredCount,0);
});

check('B5: Exhausted budget blocks dispatch',()=>{

    const b=new ProbeBelief();

    add(b,'e1',10);

    b.calls=[];

    add(b,'e2',1);

    assert.deepEqual(
        b.calls.map(c=>c.id),
        ['e1']
    );

    const result=b.get('enemy');

    assert.equal(result.deferredCount,1);

    assert.equal(
        result.deferredDetails[0].reason,
        'historical-replay-budget-exhausted'
    );

    assert.equal(info(b).deferredCount,1);
});

check('B6: Remaining budget passed to evaluator',()=>{

    const b=new ProbeBelief();

    add(b,'e1',7);

    b.calls=[];

    add(b,'e2',4);

    assert.deepEqual(
        b.calls,
        [
            {id:'e1',limit:10},
            {id:'e2',limit:3}
        ]
    );

    assert.equal(info(b).used,7);
    assert.equal(info(b).remaining,3);
    assert.equal(info(b).deferredCount,1);
});

check('B7: Later smaller evidence can use budget',()=>{

    const b=new ProbeBelief();

    add(b,'e1',7);
    add(b,'e2',4);
    add(b,'e3',3);

    assert.equal(info(b).used,10);
    assert.equal(info(b).remaining,0);
    assert.equal(b.get('enemy').deferredCount,1);
});

check('B8: Explicit per-evidence limit preserved',()=>{

    const b=new ProbeBelief();

    add(b,'e1',4,{
        maxEvaluations:3
    });

    assert.equal(info(b).used,0);
    assert.equal(b.calls[0].limit,3);
});

check('B9: Stored evidence options unchanged',()=>{

    const b=new ProbeBelief();

    add(b,'e1',7);
    add(b,'e2',2,{
        maxEvaluations:9
    });

    const record=b.records.get('enemy');

    assert.equal(
        record.evidence[1].options.maxEvaluations,
        9
    );
});

check('B10: Budget resets on rebuild',()=>{

    const b=new ProbeBelief();

    add(b,'e1',4);
    add(b,'e2',3);

    b.update('enemy',{});

    assert.equal(info(b).used,7);

    b.update('enemy',{});

    assert.equal(info(b).used,7);
});

check('B11: Deferred evaluation consumes work',()=>{

    const b=new ProbeBelief();

    add(b,'e1',4,{
        probeDeferred:true
    });

    assert.equal(info(b).used,4);
    assert.equal(b.get('enemy').deferredCount,1);
});

check('B12: Contradiction consumes work',()=>{

    const b=new ProbeBelief();

    add(b,'e1',4,{
        probeContradiction:true
    });

    assert.equal(info(b).used,4);
    assert.equal(b.get('enemy').contradictions,1);
});

check('B13: Legacy evidence remains independent',()=>{

    const b=new ProbeBelief();

    add(b,'e1',10);

    b.addEvidence(
        'enemy',
        'damage',
        {mechanics:'gen4-observed'},
        'legacy1'
    );

    assert.equal(info(b).used,10);

    assert.ok(
        b.calls.some(c=>c.id==='legacy1')
    );
});

check('B14: Invalid replay budgets rejected',()=>{

    for(const value of [
        0,-1,1.5,NaN,Infinity,null
    ]){

        assert.throws(
            ()=>new EnemyBelief({
                maxHistoricalReplayEvaluations:value
            }),
            /Invalid historical replay budget/
        );
    }
});

check('B15: Default budget remains 20000',()=>{

    const b=new EnemyBelief();

    b.update('enemy',observation());

    assert.equal(info(b).limit,20000);
});

check('B16: Adaptive budget propagation',()=>{

    const b=new AdaptiveItemBelief({
        maxHistoricalReplayEvaluations:7
    });

    b.update('enemy',observation());

    assert.equal(info(b).limit,7);
    assert.equal(info(b).remaining,7);
});

check('B17: Adaptive candidate failure consumes no work',()=>{

    const b=new AdaptiveItemBelief({
        maxCandidates:1,
        maxHistoricalReplayEvaluations:7
    });

    b.update('enemy',observation());

    add(b,'e1',5);

    assert.equal(info(b).used,0);
    assert.equal(info(b).remaining,7);

    assert.equal(
        b.get('enemy').itemExploration
            .formalEvaluationBlocked,
        true
    );
});

check('B18: Budget metadata is isolated',()=>{

    const b=new ProbeBelief();

    const result=b.get('enemy');

    result.historicalReplayBudget.used=999;

    assert.equal(info(b).used,0);
});

check('B19: Unconfirmed coverage consumes no work',()=>{

    const b=new EnemyBelief({
        maxHistoricalReplayEvaluations:1
    });

    b.update('enemy',observation());

    add(b,'e1',1,{
        candidateCoverageConfirmed:false
    });

    assert.equal(info(b).used,0);
    assert.equal(info(b).remaining,1);

    assert.equal(
        b.get('enemy').deferredDetails[0].reason,
        'candidate-coverage-unconfirmed'
    );
});

check('B20: Invalid evaluator accounting rejected',()=>{

    class InvalidProbe extends ProbeBelief {

        evaluateEvidence(evidence,builds){

            return {
                deferred:true,
                contradiction:false,
                reason:'invalid-probe',
                evaluations:999,
                builds
            };
        }
    }

    const b=new InvalidProbe();

    const before=b.get('enemy');

    assert.throws(
        ()=>add(b,'e1',1),
        /Invalid historical evaluation count/
    );

    assert.deepEqual(
        b.get('enemy'),
        before
    );
});

check('B21: Deterministic replay accounting',()=>{

    const a=new ProbeBelief();
    const b=new ProbeBelief();

    for(const belief of [a,b]){

        add(belief,'e1',4);
        add(belief,'e2',7);
        add(belief,'e3',6);
    }

    assert.deepEqual(
        a.get('enemy'),
        b.get('enemy')
    );
});

check('B22: Invalid per-evidence budget rejected',()=>{

    const b=new ProbeBelief();

    for(const value of [
        0,-1,1.5,NaN,Infinity,null
    ]){

        assert.throws(
            ()=>add(b,'invalid',1,{
                maxEvaluations:value
            }),
            /Invalid evaluation budget/
        );

        assert.equal(
            b.get('enemy').evidenceCount,
            0
        );
    }
});

check('B23: Received and dealt damage share budget',()=>{

    const b=new ProbeBelief();

    add(b,'received',6);

    b.addEvidence(
        'enemy',
        'dealtDamage',
        {
            mechanics:'gen4-historical',
            ownMove:'Body Slam',
            before:100,
            after:75,
            probeCost:4,
            completeContext:true,
            candidateCoverageConfirmed:true
        },
        'dealt'
    );

    assert.equal(info(b).used,10);
    assert.equal(info(b).remaining,0);
});

check('B24: Adaptive formal evaluator uses shared budget',()=>{

    const original=
        EnemyBelief.prototype.evaluateEvidence;

    const calls=[];

    EnemyBelief.prototype.evaluateEvidence=
        function(evidence,builds){

            calls.push({
                id:evidence.eventId,
                limit:evidence.options.maxEvaluations
            });

            const cost=evidence.options.probeCost;

            if(cost>evidence.options.maxEvaluations){

                return {
                    deferred:true,
                    contradiction:false,
                    reason:'damage-evaluation-limit',
                    evaluations:0,
                    builds
                };
            }

            return {
                deferred:false,
                contradiction:false,
                evaluations:cost,
                builds
            };
        };

    try{

        const b=new AdaptiveItemBelief({
            maxHistoricalReplayEvaluations:7
        });

        b.update('enemy',observation());

        add(b,'e1',5);

        calls.length=0;

        add(b,'e2',3);

        assert.deepEqual(calls,[
            {id:'e1',limit:7},
            {id:'e2',limit:2}
        ]);

        assert.equal(info(b).used,5);
        assert.equal(info(b).remaining,2);
        assert.equal(info(b).deferredCount,1);

    }finally{

        EnemyBelief.prototype.evaluateEvidence=
            original;
    }
});

check('B25: Budget deferral preserves candidates',()=>{

    const b=new ProbeBelief();

    add(b,'e1',10);

    const before=b.get('enemy').builds;

    add(b,'e2',1);

    assert.deepEqual(
        b.get('enemy').builds,
        before
    );
});

assert.equal(checks,25);

console.log('Historical replay budget checks:',checks);
console.log('HISTORICAL REPLAY BUDGET: PASS');
