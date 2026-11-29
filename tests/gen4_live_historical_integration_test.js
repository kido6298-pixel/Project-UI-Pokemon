'use strict';

const assert=require('node:assert/strict');
const {simulate}=require('../src/simulator');
const {RandomAgent}=require('../src/agents/random_agent');
const {createRandom}=require('../src/random');
const {team1,team2}=require('../src/test_teams');

const {
    LiveEnemyInference
}=require('../src/live_enemy_inference');

class IntegrationAgent extends RandomAgent {

    constructor(side,random,tracking){
        super(random);

        this.side=side;
        this.live=new LiveEnemyInference(side,{
            historicalTracking:tracking,
            maxHistoricalReplayEvaluations:20000
        });

        this.lines=[];
        this.events=[];

        const original=this.live.process.bind(this.live);

        this.live.process=event=>{
            this.events.push(structuredClone(event));
            return original(event);
        };
    }

    observe(line){
        this.lines.push(line);
        this.live.observe(line);
    }

    choose(request){
        this.live.updateRequest(request);
        return super.choose(request);
    }
}

function normalizeLines(lines){
    return lines.map(line=>
        /^\|t:\|\d+$/.test(line)
            ? '|t:|<TIMESTAMP>'
            : line
    );
}

function normalizeEvents(events){
    return events.map(event=>{
        const copy=structuredClone(event);
        delete copy.context.historical;
        return copy;
    });
}

function probabilityCheck(builds){
    assert.ok(Array.isArray(builds));
    assert.ok(builds.length>0);

    const ids=new Set();
    let total=0;

    for(const build of builds){
        assert.ok(build.candidateId);
        assert.ok(!ids.has(build.candidateId));
        ids.add(build.candidateId);

        assert.ok(Number.isFinite(build.probability));
        assert.ok(build.probability>=0);

        total+=build.probability;
    }

    assert.ok(Math.abs(total-1)<1e-8);
}

async function battle(seed,tracking){

    const agents=[
        new IntegrationAgent(
            'p1',createRandom(1000+seed),tracking
        ),
        new IntegrationAgent(
            'p2',createRandom(2000+seed),tracking
        )
    ];

    const result=await simulate({
        team1,
        team2,
        agent1:agents[0],
        agent2:agents[1],
        seed:[seed,23456,34567,45678]
    });

    return {agents,result};
}

function validate(run,tracking){

    const counts={
        damage:0,
        dealt:0,
        order:0,
        historical:0,
        deferred:0,
        evaluations:0
    };

    for(const agent of run.agents){

        assert.equal(
            agent.live.historicalTracking,
            tracking
        );

        assert.equal(agent.live.stats.errors,0);

        for(const event of agent.events){

            assert.ok(event.context);

            if(event.type==='damage'){
                counts.damage++;
            }else if(event.type==='dealtDamage'){
                counts.dealt++;
            }else if(event.type==='order'){
                counts.order++;
                continue;
            }else{
                continue;
            }

            if(!tracking){
                assert.equal(
                    event.context.historical,
                    undefined
                );
                continue;
            }

            const history=event.context.historical;

            assert.ok(history);
            assert.ok(history.snapshot);
            assert.ok(history.sequence>0);

            assert.equal(
                history.itemContinuityConfirmed,
                false
            );

            assert.equal(
                history.abilityContinuityConfirmed,
                false
            );
        }

        for(const record of agent.live.snapshot()){

            probabilityCheck(record.builds);

            const budget=record.historicalReplayBudget;

            assert.ok(budget);
            assert.equal(budget.limit,20000);
            assert.equal(budget.used,0);

            counts.evaluations+=budget.used;

            for(const evidence of
                agent.live.belief.records.get(record.key).evidence){

                if(
                    evidence.options.mechanics!==
                    'gen4-historical'
                ){
                    continue;
                }

                counts.historical++;

                assert.equal(tracking,true);

                assert.equal(
                    evidence.options.completeContext,
                    false
                );

                assert.equal(
                    evidence.options.candidateCoverageConfirmed,
                    false
                );

                const deferred=record.deferredDetails.some(
                    detail=>
                        detail.type===evidence.type &&
                        detail.eventId===evidence.eventId
                );

                assert.ok(deferred);

                counts.deferred++;
            }
        }

        if(tracking){

            assert.equal(agent.live.stats.damageAccepted,0);
            assert.equal(agent.live.stats.dealtDamageAccepted,0);

            assert.equal(
                agent.live.stats.historicalDamageStored,
                agent.live.stats.historicalDamageDeferred
            );

            assert.equal(
                agent.live.stats.historicalDealtDamageStored,
                agent.live.stats.historicalDealtDamageDeferred
            );
        }
    }

    return counts;
}

async function main(){

    const started=performance.now();

    const total={
        battles:100,
        protocolMatches:0,
        damage:0,
        dealt:0,
        order:0,
        historical:0,
        deferred:0,
        evaluations:0
    };

    const references=[];

    console.log('=== PAIRED LIVE BATTLE REGRESSION ===');

    for(let i=1;i<=100;i++){

        const normal=await battle(i,false);
        const tracked=await battle(i,true);

        assert.equal(normal.result.limited,false);
        assert.equal(tracked.result.limited,false);

        for(let side=0;side<2;side++){

            const a=normal.agents[side];
            const b=tracked.agents[side];

            assert.deepEqual(
                normalizeLines(a.lines),
                normalizeLines(b.lines),
                'Battle protocol mismatch: seed '+i
            );

            assert.deepEqual(
                normalizeEvents(a.events),
                normalizeEvents(b.events),
                'Battle observation mismatch: seed '+i
            );

            total.protocolMatches++;
        }

        const a=validate(normal,false);
        const b=validate(tracked,true);

        for(const key of [
            'damage','dealt','order',
            'historical','deferred','evaluations'
        ]){
            total[key]+=b[key];
        }

        if(i<=10){
            references.push(
                tracked.agents.map(agent=>({
                    lines:normalizeLines(agent.lines),
                    events:agent.events,
                    stats:agent.live.snapshot()
                }))
            );
        }

        if(i%10===0){
            console.log(
                i+'/100',
                'Historical='+total.historical,
                'Deferred='+total.deferred
            );
        }
    }

    assert.equal(total.protocolMatches,200);
    assert.ok(total.damage>0);
    assert.ok(total.dealt>0);
    assert.ok(total.order>0);
    assert.ok(total.historical>0);
    assert.equal(total.historical,total.deferred);
    assert.equal(total.evaluations,0);

    console.log('\n=== DETERMINISTIC REPLAY ===');

    for(let i=1;i<=10;i++){

        const replay=await battle(i,true);

        const actual=replay.agents.map(agent=>({
            lines:normalizeLines(agent.lines),
            events:agent.events,
            stats:agent.live.snapshot()
        }));

        assert.deepEqual(actual,references[i-1]);

        console.log('Seed '+i+': PASS');
    }

    console.log('\n=== INTEGRATION SUMMARY ===');
    console.table(total);

    console.log(
        'Protocol comparisons: 200/200 PASS'
    );

    console.log(
        'Deterministic replay: 10/10 PASS'
    );

    console.log(
        'Timestamp-only normalization: VERIFIED'
    );

    console.log(
        'LIVE HISTORICAL INTEGRATION: PASS'
    );

    console.log(
        'Seconds:',
        ((performance.now()-started)/1000).toFixed(3)
    );
}

main().catch(error=>{
    console.error(error);
    process.exitCode=1;
});