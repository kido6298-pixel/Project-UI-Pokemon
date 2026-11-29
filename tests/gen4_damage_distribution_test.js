'use strict';

const assert=require('node:assert/strict');

const {
    buildDamageDistribution:build,
    getDamageLikelihood:likelihood
}=require('../src/gen4_damage_distribution');

const {
    predictDamage
}=require('../src/damage');

let count=0;

function check(name,fn){
    fn();
    count++;
    console.log(name+': PASS');
}

function near(a,b){
    assert.ok(Math.abs(a-b)<1e-12);
}

const rolls=[
    40,40,
    41,41,41,
    42,42,42,42,
    43,43,43,
    44,44,44,
    45
];

function fixture(){
    return build({rolls,mode:'single'});
}

check('Sixteen damage rolls',()=>{
    const r=fixture();

    assert.equal(r.ready,true);
    assert.equal(r.rollCount,16);
    assert.equal(r.uniqueCount,6);
    assert.equal(r.min,40);
    assert.equal(r.max,45);
});

check('Duplicate roll frequency preserved',()=>{
    const r=fixture();

    near(likelihood(r,42),4/16);
    near(likelihood(r,45),1/16);
    near(likelihood(r,40),2/16);
});

check('Probability normalization',()=>{
    near(
        fixture().distribution.reduce(
            (sum,d)=>sum+d.probability,0
        ),
        1
    );
});

check('Weighted average',()=>{
    near(
        fixture().average,
        rolls.reduce((a,b)=>a+b,0)/16
    );
});

check('Out of range damage',()=>{
    assert.equal(likelihood(fixture(),39),0);
    assert.equal(likelihood(fixture(),46),0);
});

check('Gap inside damage range',()=>{
    const r=build({
        mode:'single',
        rolls:[
            ...Array(8).fill(40),
            ...Array(8).fill(42)
        ]
    });

    assert.equal(likelihood(r,41),0);
});

check('Tolerance likelihood',()=>{
    near(likelihood(fixture(),42,1),10/16);
});

check('Wide tolerance',()=>{
    near(likelihood(fixture(),42,10),1);
});

check('Fixed damage',()=>{
    const r=build({
        mode:'fixed',
        rolls:[50]
    });

    assert.equal(r.ready,true);
    assert.equal(likelihood(r,50),1);
    assert.equal(likelihood(r,49),0);
});

check('Repeated fixed damage',()=>{
    const r=build({
        mode:'fixed',
        rolls:Array(16).fill(50)
    });

    assert.equal(r.ready,true);
    assert.equal(likelihood(r,50),1);
});

check('Immunity',()=>{
    const r=build({
        mode:'immune',
        rolls:[0]
    });

    assert.equal(r.ready,true);
    assert.equal(likelihood(r,0),1);
    assert.equal(likelihood(r,1),0);
});

check('All rolls identical',()=>{
    const r=build({
        mode:'single',
        rolls:Array(16).fill(1)
    });

    assert.equal(r.ready,true);
    assert.equal(r.uniqueCount,1);
    assert.equal(likelihood(r,1),1);
});

for(const [name,input] of [
    ['Unknown mode',{rolls}],
    ['Multi-hit',{rolls,mode:'multi'}],
    ['OHKO',{rolls,mode:'ohko'}],
    ['Empty rolls',{rolls:[],mode:'single'}],
    ['Missing rolls',{mode:'single'}],
    ['Wrong roll count',{rolls:[50],mode:'single'}],
    ['Nested rolls',{rolls:[[1,2]],mode:'single'}],
    ['Negative rolls',{rolls:[-1],mode:'fixed'}],
    ['Fractional rolls',{rolls:[1.5],mode:'fixed'}],
    ['Nonfinite rolls',{rolls:[Infinity],mode:'fixed'}],
    ['Mixed fixed damage',{rolls:[40,50],mode:'fixed'}],
    ['Invalid immunity',{rolls:[1],mode:'immune'}],
    ['Zero fixed damage',{rolls:[0],mode:'fixed'}],
    ['Zero single damage',{
        rolls:Array(16).fill(0),
        mode:'single'
    }]
]){
    check(name+' deferred',()=>{
        const r=build(input);

        assert.equal(r.ready,false);
        assert.equal(r.distribution,null);
        assert.equal(likelihood(r,50),null);
    });
}

check('Invalid observed damage rejected',()=>{
    assert.throws(()=>likelihood(fixture(),-1));
    assert.throws(()=>likelihood(fixture(),1.5));
});

check('Invalid tolerance rejected',()=>{
    assert.throws(()=>likelihood(fixture(),42,-1));
});

check('Input immutability',()=>{
    const input={rolls:[...rolls],mode:'single'};
    const before=structuredClone(input);

    build(input);

    assert.deepEqual(input,before);
});

const attacker={
    species:'Infernape',
    level:50,
    nature:'Hardy',
    ability:'Blaze',
    item:'',
    evs:{atk:252,spa:252}
};

const defender={
    species:'Snorlax',
    level:50,
    nature:'Hardy',
    ability:'Immunity',
    item:''
};

for(const isCrit of [false,true]){
    check(
        'Engine integration critical='+isCrit,
        ()=>{
            const damage=predictDamage({
                attacker,
                defender,
                move:'Flamethrower',
                moveOptions:{isCrit}
            });

            const r=build({
                rolls:damage.rolls,
                mode:'single'
            });

            assert.equal(r.ready,true);
            assert.equal(r.min,damage.min);
            assert.equal(r.max,damage.max);
            near(r.average,damage.average);

            for(const value of new Set(damage.rolls)){
                near(
                    likelihood(r,value),
                    damage.rolls.filter(
                        n=>n===value
                    ).length/16
                );
            }

            console.log(JSON.stringify({
                isCrit,
                min:r.min,
                max:r.max,
                rollCount:r.rollCount,
                uniqueCount:r.uniqueCount
            }));
        }
    );
}

check('Engine fixed damage integration',()=>{
    const damage=predictDamage({
        attacker,
        defender,
        move:'Seismic Toss'
    });

    const r=build({
        rolls:damage.rolls,
        mode:'fixed'
    });

    assert.equal(r.ready,true);
    assert.equal(likelihood(r,50),1);
});

check('Engine immunity integration',()=>{
    const damage=predictDamage({
        attacker,
        defender:{
            ...defender,
            species:'Gengar'
        },
        move:'Close Combat'
    });

    const r=build({
        rolls:damage.rolls,
        mode:'immune'
    });

    assert.equal(r.ready,true);
    assert.equal(likelihood(r,0),1);
});

console.log('Damage distribution scenarios:',count);
console.log('GEN4 DAMAGE DISTRIBUTION: PASS');
