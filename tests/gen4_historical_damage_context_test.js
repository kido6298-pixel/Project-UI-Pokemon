'use strict';

const assert=require('node:assert/strict');

const {
    resolveHistoricalHP:hp,
    createHistoricalSnapshot:snapshot,
    resolveHistoricalDamageContext:resolve,
    HistoricalStateTimeline
}=require('../src/gen4_historical_damage_context');

const {
    displayHP
}=require('../src/hp_inference');

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

const observed={
    hp:50,
    item:'Life Orb',
    ability:'Blaze',
    status:'',
    boosts:{atk:0,spa:0}
};

const build={
    candidateId:'test',
    probability:1,
    maxHP:200,
    config:{
        species:'Infernape',
        level:50,
        ability:'Pressure',
        item:'Leftovers',
        curHP:200,
        status:'brn',
        boosts:{spa:2}
    }
};

function context(patch={},options={}){
    return resolve({
        build,
        snapshot:snapshot({
            ...observed,
            ...patch
        }),
        ...options
    });
}

check('Full HP',()=>{
    assert.deepEqual(
        hp({hp:100,maxHP:200}).values,[200]
    );
});

check('Half HP uncertainty',()=>{
    assert.deepEqual(
        hp({hp:50,maxHP:200}).values,[99,100]
    );
});

check('Object HP observation',()=>{
    assert.deepEqual(
        hp({
            hp:{percent:50},
            maxHP:200
        }).values,[99,100]
    );
});

check('Exact HP',()=>{
    assert.deepEqual(
        hp({
            hp:{current:99,max:200},
            maxHP:200,
            mode:'exact'
        }).values,[99]
    );
});

check('Exact maximum mismatch',()=>{
    assert.equal(
        hp({
            hp:{current:99,max:201},
            maxHP:200,
            mode:'exact'
        }).ready,false
    );
});

check('Explicit HP range',()=>{
    assert.deepEqual(
        hp({
            hp:{min:98,max:100},
            maxHP:200,
            mode:'range'
        }).values,[98,99,100]
    );
});

check('Unknown HP deferred',()=>{
    assert.equal(
        hp({hp:null,maxHP:200}).ready,false
    );
});

check('Fractional percent deferred',()=>{
    assert.equal(
        hp({hp:50.5,maxHP:200}).ready,false
    );
});

check('Impossible displayed HP',()=>{
    assert.equal(
        hp({hp:1,maxHP:50}).ready,false
    );
});

check('Invalid HP range',()=>{
    assert.equal(
        hp({
            hp:{min:99,max:98},
            maxHP:200,
            mode:'range'
        }).ready,false
    );
});

check('Exhaustive displayed HP reconstruction',()=>{
    let comparisons=0;

    for(let maxHP=1;maxHP<=714;maxHP++){
        const expected=Array.from(
            {length:101},()=>[]
        );

        for(let n=0;n<=maxHP;n++){
            expected[displayHP(n,maxHP)].push(n);
        }

        for(let percent=0;percent<=100;percent++){
            const result=hp({
                hp:percent,
                maxHP
            });

            assert.deepEqual(
                result.values,
                expected[percent]
            );

            comparisons++;
        }
    }

    console.log('HP comparisons:',comparisons);
});

check('Historical item restored',()=>{
    const r=context();

    assert.equal(r.ready,true);

    assert.ok(r.configs.every(
        c=>c.item==='Life Orb'
    ));
});

check('Historical empty item restored',()=>{
    const r=context({item:''});

    assert.equal(r.ready,true);
    assert.ok(r.configs.every(c=>c.item===''));
});

check('Unknown item deferred',()=>{
    const r=context({item:null});

    assert.ok(r.reasons.includes(
        'historical-item-unknown'
    ));
});

check('Explicit item continuity',()=>{
    const r=context(
        {item:null},
        {itemContinuityConfirmed:true}
    );

    assert.equal(r.ready,true);
    assert.ok(r.configs.every(
        c=>c.item==='Leftovers'
    ));
});

check('Historical ability restored',()=>{
    const r=context();

    assert.ok(r.configs.every(
        c=>c.ability==='Blaze'
    ));
});

check('Unknown ability deferred',()=>{
    const r=context({ability:null});

    assert.ok(r.reasons.includes(
        'historical-ability-unknown'
    ));
});

check('Explicit ability continuity',()=>{
    const r=context(
        {ability:null},
        {abilityContinuityConfirmed:true}
    );

    assert.equal(r.ready,true);
    assert.ok(r.configs.every(
        c=>c.ability==='Pressure'
    ));
});

check('Historical status and boosts restored',()=>{
    const r=context();

    assert.ok(r.configs.every(c=>
        c.status===''&&c.boosts.spa===0
    ));
});

check('Unknown status deferred',()=>{
    assert.equal(
        context({status:null}).ready,false
    );
});

check('Unknown boosts deferred',()=>{
    assert.equal(
        context({boosts:null}).ready,false
    );
});

check('Historical fainted state deferred',()=>{
    assert.equal(
        context({hp:0}).ready,false
    );
});

check('Historical HP alternatives preserved',()=>{
    const r=context();

    assert.deepEqual(
        r.configs.map(c=>c.curHP),[99,100]
    );
});

check('Candidate input immutability',()=>{
    const before=structuredClone(build);

    const r=context();

    r.configs[0].boosts.spa=6;
    r.configs[0].item='Invalid';

    assert.deepEqual(build,before);
    assert.equal(r.configs[1].boosts.spa,0);
});

check('Timeline reveal and transition',()=>{
    const timeline=new HistoricalStateTimeline();

    timeline.append({
        sequence:1,
        turn:1,
        observed:{
            ...observed,
            item:null,
            ability:null
        },
        source:'test'
    });

    const reveal=timeline.append({
        sequence:2,
        turn:1,
        observed,
        source:'test'
    });

    assert.deepEqual(
        reveal.changes.map(c=>c.kind),
        ['revealed','revealed']
    );

    const change=timeline.append({
        sequence:3,
        turn:2,
        observed:{
            ...observed,
            item:'',
            ability:'Pressure'
        },
        source:'test'
    });

    assert.deepEqual(
        change.changes.map(c=>c.kind),
        ['observed-change','observed-change']
    );

    assert.equal(
        timeline.at(1).snapshot.itemKnown,false
    );

    assert.equal(
        timeline.at(2).snapshot.item,'Life Orb'
    );

    assert.equal(
        timeline.at(3).snapshot.item,''
    );
});

check('Timeline unknown transition',()=>{
    const timeline=new HistoricalStateTimeline();

    timeline.append({
        sequence:1,
        observed,
        source:'test'
    });

    const r=timeline.append({
        sequence:2,
        observed:{...observed,item:null},
        source:'test'
    });

    assert.equal(r.changes[0].kind,'unknown');
});

check('Timeline duplicate rejected',()=>{
    const timeline=new HistoricalStateTimeline();

    const entry={
        sequence:1,
        observed,
        source:'test'
    };

    timeline.append(entry);

    assert.throws(()=>timeline.append(entry));
    assert.equal(timeline.snapshot().length,1);
});

check('Timeline immutable snapshots',()=>{
    const timeline=new HistoricalStateTimeline();
    const input=structuredClone(observed);

    timeline.append({
        sequence:1,
        observed:input,
        source:'test'
    });

    input.boosts.spa=6;

    const r=timeline.at(1);

    r.snapshot.item='Invalid';

    assert.equal(
        timeline.at(1).snapshot.item,'Life Orb'
    );

    assert.equal(
        timeline.at(1).snapshot.boosts.spa,0
    );
});

check('Timeline sequence lookup',()=>{
    const timeline=new HistoricalStateTimeline();

    timeline.append({
        sequence:5,
        observed,
        source:'test'
    });

    assert.equal(timeline.at(4),null);
    assert.equal(timeline.at(10).sequence,5);
});

check('Invalid arguments rejected',()=>{
    assert.throws(()=>hp({hp:50,maxHP:0}));
    assert.throws(()=>hp({
        hp:50,maxHP:200,mode:'invalid'
    }));

    assert.throws(()=>resolve({}));
});

console.log('Historical context scenarios:',count);
console.log('GEN4 HISTORICAL DAMAGE CONTEXT: PASS');
