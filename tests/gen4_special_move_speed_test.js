"use strict";

const assert=require("node:assert/strict");

const {
    effectiveSpeedGen4
}=require("../src/speed");

const {
    gyroBallPower
}=require("../src/gen4_special_move_power");

const {
    predictSpecialDamage
}=require("../src/gen4_special_move_damage");

const {
    resolveEffectiveSpeeds,
    predictSpecialDamageWithSpeed
}=require("../src/gen4_special_move_speed");

function pokemon(species,options={}){
    return {
        species,
        config:{
            level:50,
            nature:"Hardy",
            ivs:{
                hp:31,atk:31,def:31,
                spa:31,spd:31,spe:31
            },
            evs:{
                hp:0,atk:0,def:0,
                spa:0,spd:0,spe:0
            },
            ...options
        }
    };
}

const base={
    own:pokemon("Bronzong",{
        nature:"Brave",
        ability:"Levitate",
        ivs:{
            hp:31,atk:31,def:31,
            spa:31,spd:31,spe:0
        }
    }),
    enemy:pokemon("Tyranitar",{
        ability:"Sand Stream"
    }),
    move:"Gyro Ball"
};

function variant(
    ownOptions={},
    enemyOptions={},
    extra={}
){
    return {
        ...structuredClone(base),
        own:{
            ...base.own,
            config:{
                ...base.own.config,
                ...ownOptions
            }
        },
        enemy:{
            ...base.enemy,
            config:{
                ...base.enemy.config,
                ...enemyOptions
            }
        },
        ...extra
    };
}

const cases=[
    ["Normal",variant()],
    ["Own paralysis",variant({status:"par"})],
    ["Enemy paralysis",variant({}, {status:"par"})],
    ["Own Scarf",variant({item:"Choice Scarf"})],
    ["Enemy Scarf",variant({}, {item:"Choice Scarf"})],
    ["Own Iron Ball",variant({item:"Iron Ball"})],
    ["Enemy Iron Ball",variant({}, {item:"Iron Ball"})],
    ["Own Macho Brace",variant({item:"Macho Brace"})],
    ["Own boost +2",variant({boosts:{spe:2}})],
    ["Enemy boost +2",variant({}, {boosts:{spe:2}})],
    ["Own boost -2",variant({boosts:{spe:-2}})],
    ["Own Tailwind",variant({}, {},{
        ownSpeedContext:{tailwind:true}
    })],
    ["Enemy Tailwind",variant({}, {},{
        enemySpeedContext:{tailwind:true}
    })],
    ["Embargo",variant({item:"Choice Scarf"}, {},{
        ownSpeedContext:{embargo:true}
    })],
    ["Quick Feet",variant({
        ability:"Quick Feet",
        status:"par"
    })],
    ["Gastro Acid",variant({
        ability:"Quick Feet",
        status:"par"
    }, {},{
        ownSpeedContext:{gastroacid:true}
    })],
    ["Slow Start",variant({
        ability:"Slow Start"
    }, {},{
        ownSpeedContext:{slowStartActive:true}
    })],
    ["Unburden",variant({
        ability:"Unburden"
    }, {},{
        ownSpeedContext:{unburdenActive:true}
    })],
    ["Swift Swim",variant({
        ability:"Swift Swim"
    }, {},{
        field:{weather:"Rain"}
    })],
    ["Chlorophyll",variant({
        ability:"Chlorophyll"
    }, {},{
        field:{weather:"Sun"}
    })],
    ["Weather suppression",variant({
        ability:"Swift Swim"
    }, {
        ability:"Cloud Nine"
    },{
        field:{weather:"Rain"}
    })]
];

const results=[];

for(const [name,input] of cases){
    const before=structuredClone(input);

    const result=predictSpecialDamageWithSpeed(input);

    assert.equal(result.status,"evaluated");
    assert.equal(result.speedSource,"gen4_speed_adapter");
    assert.equal(result.executionAuthorized,false);
    assert.equal(result.formalEvidenceAuthorized,false);
    assert.equal(result.turnOutcomeCalculated,false);

    const ownContext={
        ...input.ownSpeedContext
    };

    const enemyContext={
        ...input.enemySpeedContext
    };

    if(input.field?.weather){
        ownContext.weather=input.field.weather;
        enemyContext.weather=input.field.weather;
    }

    if(name==="Weather suppression"){
        ownContext.weatherSuppressed=true;
        enemyContext.weatherSuppressed=true;
    }

    const expected={
        own:effectiveSpeedGen4({
            ...input.own.config,
            species:input.own.species
        },ownContext),
        enemy:effectiveSpeedGen4({
            ...input.enemy.config,
            species:input.enemy.species
        },enemyContext)
    };

    assert.deepEqual(result.effectiveSpeeds,expected);

    assert.equal(
        result.basePower,
        gyroBallPower(expected.own,expected.enemy)
    );

    const direct=predictSpecialDamage({
        ...input,
        effectiveSpeeds:expected
    });

    assert.deepEqual(result.rolls,direct.rolls);
    assert.deepEqual(result.hpLossRolls,direct.hpLossRolls);
    assert.deepEqual(input,before);

    results.push(result);

    console.log(
        `${name}: PASS `+
        `speed=${expected.own}/${expected.enemy} `+
        `BP=${result.basePower} `+
        `damage=${result.minDamage}-${result.maxDamage}`
    );
}

const normal=results[0];

assert.ok(results[1].basePower>normal.basePower);
assert.ok(results[2].basePower<normal.basePower);
assert.ok(results[3].basePower<normal.basePower);
assert.ok(results[4].basePower>normal.basePower);
assert.ok(results[5].basePower>normal.basePower);
assert.ok(results[6].basePower<normal.basePower);
assert.equal(results[13].basePower,normal.basePower);
assert.equal(results[20].basePower,normal.basePower);

for(const extra of [
    {trickRoom:true},
    {enemy:{
        ...base.enemy,
        config:{
            ...base.enemy.config,
            item:"Quick Claw"
        }
    }}
]){
    const result=predictSpecialDamageWithSpeed({
        ...base,...extra
    });

    assert.equal(result.basePower,normal.basePower);
    assert.deepEqual(result.effectiveSpeeds,
        normal.effectiveSpeeds);
}

console.log("Action order independence: PASS");

for(const move of [
    "Grass Knot",
    "Low Kick",
    "Hidden Power",
    "Seismic Toss",
    "Night Shade",
    "Dragon Rage",
    "Sonic Boom"
]){
    const input={...base,move};

    assert.deepEqual(
        predictSpecialDamageWithSpeed(input),
        predictSpecialDamage(input)
    );
}

console.log("Non-Gyro Ball compatibility: 7/7");

const invalid=[
    {...base,effectiveSpeeds:{own:1,enemy:999}},
    {...base,ownSpeedContext:{tailwind:"yes"}},
    {...base,ownSpeedContext:{baseSpeed:999}},
    {...base,enemySpeedContext:{boost:6}},
    {...base,ownSpeedContext:{activation:"active"}},
    {...base,ownSpeedContext:[]},
    {...base,field:{weather:"Rain"},
        ownSpeedContext:{weather:"Sun"}}
];

for(const input of invalid){
    assert.throws(
        ()=>predictSpecialDamageWithSpeed(input)
    );
}

assert.throws(()=>resolveEffectiveSpeeds({
    own:null,
    enemy:base.enemy
}));

console.log("Invalid input protection: 8/8");

const start=performance.now();

for(let i=0;i<100;i++){
    for(let j=0;j<cases.length;j++){
        assert.deepEqual(
            predictSpecialDamageWithSpeed(cases[j][1]),
            results[j]
        );
    }
}

const count=100*cases.length;

console.log("Deterministic evaluations:",count+"/"+count);
console.log(
    "Mean evaluation ms:",
    ((performance.now()-start)/count).toFixed(6)
);
console.log("Speed integration cases:",cases.length);
console.log("Input immutability: PASS");
console.log("GEN4 SPECIAL MOVE SPEED: PASS");
