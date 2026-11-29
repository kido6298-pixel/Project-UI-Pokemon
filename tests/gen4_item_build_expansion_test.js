'use strict';

const assert=require('node:assert/strict');

const {
    expandItemBuilds:expand
}=require('../src/gen4_item_build_expansion');

const {
    estimateEnemyBuilds
}=require('../src/enemy_builds');

const {
    predictDamage
}=require('../src/damage');

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function fixture(species='Garchomp'){
    const observed={
        species,
        item:null,
        hp:100
    };

    const builds=estimateEnemyBuilds(observed)
        .map((build,i)=>({
            ...build,
            candidateId:'base-'+i
        }));

    return {observed,builds};
}

function mass(builds){
    return builds.reduce(
        (sum,b)=>sum+b.probability,0
    );
}

function near(a,b){
    assert.ok(Math.abs(a-b)<1e-10);
}

for(const species of [
    'Garchomp',
    'Zapdos',
    'Bronzong',
    'Heatran',
    'Infernape',
    'Suicune'
]){
    check(species+' expansion integrity',()=>{
        const input=fixture(species);
        const result=expand(input);

        assert.equal(result.ready,true);
        assert.equal(
            result.itemCoverageConfirmed,false
        );

        assert.equal(
            result.builds.length,
            result.requiredCount
        );

        assert.equal(
            new Set(result.builds.map(
                b=>b.candidateId
            )).size,
            result.builds.length
        );

        near(mass(result.builds),1);

        for(const base of input.builds){
            const children=result.builds.filter(
                b=>b.baseCandidateId===base.candidateId
            );

            near(
                mass(children),
                base.probability/mass(input.builds)
            );

            for(const child of children){
                assert.deepEqual(
                    {...child.config,item:base.config.item},
                    base.config
                );

                assert.deepEqual(
                    child.stats,base.stats
                );

                assert.equal(
                    child.maxHP,base.maxHP
                );
            }
        }
    });
}

check('Known item',()=>{
    const input=fixture();

    input.observed.item='Life Orb';

    const result=expand(input);

    assert.equal(result.ready,true);
    assert.equal(result.itemCoverageConfirmed,true);

    assert.equal(
        result.builds.length,input.builds.length
    );

    assert.ok(result.builds.every(
        b=>b.config.item==='Life Orb'
    ));
});

check('Confirmed empty item',()=>{
    const input=fixture();

    input.observed.item='';

    const result=expand(input);

    assert.equal(result.itemCoverageConfirmed,true);
    assert.ok(result.builds.every(
        b=>b.config.item===''
    ));
});

check('Unknown item remains uncertain',()=>{
    const result=expand(fixture());

    assert.equal(result.itemCoverageConfirmed,false);

    assert.ok(
        new Set(result.builds.map(
            b=>b.config.item
        )).size>1
    );
});

check('Stage expansion',()=>{
    const input=fixture();

    const results=[0,1,2].map(stage=>
        expand({...input,stage})
    );

    for(const r of results){
        assert.equal(r.ready,true);
        near(mass(r.builds),1);
    }

    assert.ok(
        results[1].requiredCount>
        results[0].requiredCount
    );

    assert.ok(
        results[2].requiredCount>
        results[1].requiredCount
    );

    assert.equal(
        results[2].itemCoverageConfirmed,false
    );
});

check('Candidate budget deferral',()=>{
    const input=fixture();

    const result=expand({
        ...input,
        stage:2,
        maxCandidates:100
    });

    assert.equal(result.ready,false);
    assert.equal(
        result.reason,'item-candidate-limit'
    );

    assert.ok(result.requiredCount>100);

    assert.deepEqual(
        result.builds,input.builds
    );

    assert.notEqual(
        result.builds,input.builds
    );
});

check('Exact candidate budget',()=>{
    const input=fixture();

    const first=expand(input);

    const result=expand({
        ...input,
        maxCandidates:first.requiredCount
    });

    assert.equal(result.ready,true);
});

check('Duplicate candidate rejected',()=>{
    const input=fixture();

    input.builds.push(input.builds[0]);

    assert.throws(()=>expand(input));
});

check('Negative probability rejected',()=>{
    const input=fixture();

    input.builds[0].probability=-1;

    assert.throws(()=>expand(input));
});

check('Zero total probability rejected',()=>{
    const input=fixture();

    for(const b of input.builds){
        b.probability=0;
    }

    assert.throws(()=>expand(input));
});

check('Zero mass candidate not expanded',()=>{
    const input=fixture();

    input.builds[0].probability=0;

    const result=expand(input);

    assert.ok(result.builds.every(
        b=>b.baseCandidateId!=='base-0'
    ));

    near(mass(result.builds),1);
});

check('Invalid candidate budget rejected',()=>{
    assert.throws(()=>expand({
        ...fixture(),
        maxCandidates:0
    }));
});

check('Invalid stage rejected',()=>{
    assert.throws(()=>expand({
        ...fixture(),
        stage:3
    }));
});

check('Deterministic expansion',()=>{
    const input=fixture();

    assert.deepEqual(
        expand(input),expand(input)
    );
});

check('Input immutability',()=>{
    const input=fixture();
    const before=structuredClone(input);

    const result=expand(input);

    result.builds[0].config.evs.hp=100;

    assert.deepEqual(input,before);
});

check('Expanded damage calculation',()=>{
    const result=expand(fixture());

    const lifeOrb=result.builds.find(
        b=>b.config.item==='Life Orb'
    );

    const plain=result.builds.find(
        b=>b.baseCandidateId===lifeOrb.baseCandidateId&&
        b.config.item===''
    );

    assert.ok(plain);

    const defender={
        species:'Snorlax',
        level:50,
        nature:'Hardy',
        ability:'Immunity',
        item:''
    };

    const damage=build=>predictDamage({
        attacker:build.config,
        defender,
        move:'Earthquake'
    });

    assert.ok(
        damage(lifeOrb).average>
        damage(plain).average
    );
});

console.log('Item build expansion scenarios:',count);
console.log('GEN4 ITEM BUILD EXPANSION: PASS');
