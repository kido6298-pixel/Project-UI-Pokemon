"use strict";

const assert=require("node:assert/strict");
const {performance}=require("node:perf_hooks");
const {Dex}=require("pokemon-showdown");

const {
    gyroBallPower,
    weightPower,
    hiddenPower,
    fixedDamage,
    resolveSpecialMove
}=require("../src/gen4_special_move_power");

const dex=Dex.mod("gen4");

let assertions=0;

function equal(actual,expected) {
    assert.deepEqual(actual,expected);
    assertions++;
}

function check(value,message) {
    assert.ok(value,message);
    assertions++;
}

function rejects(fn) {
    assert.throws(fn);
    assertions++;
}

console.log("=== GYRO BALL POWER ===");

const gyroCases=[
    [100,1,1],
    [100,100,26],
    [100,200,51],
    [50,200,101],
    [25,149,150],
    [25,150,150],
    [1,1000,150],
    [1000,1,1]
];

for (const [own,enemy,expected] of gyroCases) {
    equal(
        gyroBallPower(own,enemy),
        expected
    );
}

for (const invalid of [
    0,-1,1.5,NaN,Infinity,undefined
]) {
    rejects(()=>gyroBallPower(invalid,100));
    rejects(()=>gyroBallPower(100,invalid));
}

console.log(
    "Gyro Ball cases:",
    gyroCases.length+"/"+gyroCases.length
);

console.log("=== WEIGHT POWER BOUNDARIES ===");

const weightCases=[
    [0.1,20],
    [9.9,20],
    [10,40],
    [24.9,40],
    [25,60],
    [49.9,60],
    [50,80],
    [99.9,80],
    [100,100],
    [199.9,100],
    [200,120],
    [999.9,120]
];

for (const [weight,expected] of weightCases) {
    equal(weightPower(weight),expected);
}

for (const invalid of [
    0,-1,NaN,Infinity,undefined,"100"
]) {
    rejects(()=>weightPower(invalid));
}

console.log(
    "Weight boundaries:",
    weightCases.length+"/"+weightCases.length
);

console.log("=== HIDDEN POWER KNOWN CASES ===");

const all31={
    hp:31,atk:31,def:31,
    spe:31,spa:31,spd:31
};

const all30={
    hp:30,atk:30,def:30,
    spe:30,spa:30,spd:30
};

const all0={
    hp:0,atk:0,def:0,
    spe:0,spa:0,spd:0
};

const ice={
    hp:31,atk:30,def:30,
    spe:31,spa:31,spd:31
};

equal(
    hiddenPower(all31),
    {type:"Dark",basePower:70}
);

equal(
    hiddenPower(all30),
    {type:"Fighting",basePower:70}
);

equal(
    hiddenPower(all0),
    {type:"Fighting",basePower:30}
);

equal(
    hiddenPower(ice),
    {type:"Ice",basePower:70}
);

for (const invalid of [
    -1,32,1.5,NaN,Infinity,undefined
]) {
    rejects(()=>hiddenPower({
        ...all31,
        atk:invalid
    }));
}

rejects(()=>hiddenPower({}));
rejects(()=>hiddenPower(null));

console.log("Known Hidden Power cases: PASS");

console.log("=== SHOWDOWN HIDDEN POWER COMPARISON ===");

check(
    typeof dex.getHiddenPower==="function",
    "Showdown Hidden Power API unavailable"
);

const stats=[
    "hp","atk","def","spe","spa","spd"
];

const types=new Set();
const powers=new Set();

let comparisons=0;
const start=performance.now();

for (let pattern=0;pattern<4096;pattern++) {
    const ivs={};

    for (let i=0;i<stats.length;i++) {
        ivs[stats[i]]=
            (pattern>>(i*2))&3;
    }

    const before=structuredClone(ivs);

    const actual=hiddenPower(ivs);
    const expected=dex.getHiddenPower(ivs);

    equal(actual.type,expected.type);
    equal(actual.basePower,expected.power);
    equal(ivs,before);

    types.add(actual.type);
    powers.add(actual.basePower);

    comparisons++;
}

equal(types.size,16);
equal(powers.size,41);

console.log(
    "Showdown Hidden Power comparisons:",
    comparisons+"/"+comparisons
);

console.log("Hidden Power types:",types.size);
console.log("Hidden Power powers:",powers.size);

console.log(
    "Comparison elapsed ms:",
    (performance.now()-start).toFixed(3)
);

console.log("=== FIXED DAMAGE ===");

for (let level=1;level<=100;level++) {
    equal(
        fixedDamage("seismictoss",level),
        level
    );

    equal(
        fixedDamage("nightshade",level),
        level
    );

    equal(
        fixedDamage("dragonrage",level),
        40
    );

    equal(
        fixedDamage("sonicboom",level),
        20
    );
}

rejects(()=>fixedDamage("seismictoss",0));
rejects(()=>fixedDamage("nightshade",101));
rejects(()=>fixedDamage("earthquake",50));

console.log("Fixed damage cases: 400/400");

console.log("=== SPECIAL MOVE RESOLUTION ===");

const cases=[
    [
        {
            move:"Gyro Ball",
            ownSpeed:40,
            enemySpeed:160
        },
        "variable_power",101
    ],
    [
        {
            move:"Grass Knot",
            enemyWeightKg:202
        },
        "variable_power",120
    ],
    [
        {
            move:"Low Kick",
            enemyWeightKg:9.9
        },
        "variable_power",20
    ],
    [
        {
            move:"Hidden Power",
            ivs:ice
        },
        "hidden_power",70
    ],
    [
        {
            move:"Seismic Toss",
            level:50
        },
        "fixed_damage",50
    ],
    [
        {
            move:"Night Shade",
            level:50
        },
        "fixed_damage",50
    ],
    [
        {
            move:"Dragon Rage",
            level:50
        },
        "fixed_damage",40
    ],
    [
        {
            move:"Sonic Boom",
            level:50
        },
        "fixed_damage",20
    ]
];

const baselines=[];

for (const [input,kind,value] of cases) {
    const before=structuredClone(input);

    const result=resolveSpecialMove(input);

    equal(result.status,"resolved");
    equal(result.kind,kind);

    equal(
        result.basePower ??
        result.nominalDamage,
        value
    );

    equal(result.damageCalculated,false);
    equal(result.turnOutcomeCalculated,false);
    equal(result.diagnosticOnly,true);
    equal(result.executionAuthorized,false);
    equal(result.formalEvidenceAuthorized,false);
    equal(input,before);

    baselines.push(result);

    console.log(JSON.stringify(result));
}

equal(
    resolveSpecialMove({
        move:"Hidden Power",
        ivs:ice
    }).damageCategory,
    "Special"
);

for (const move of [
    "Explosion",
    "Pursuit",
    "Sucker Punch",
    "Earthquake",
    "Counter",
    "Protect"
]) {
    const result=resolveSpecialMove({move});

    equal(result.status,"unsupported");
    equal(result.executionAuthorized,false);
}

rejects(()=>resolveSpecialMove({
    move:"Gyro Ball"
}));

rejects(()=>resolveSpecialMove({
    move:"Grass Knot"
}));

rejects(()=>resolveSpecialMove({
    move:"Hidden Power"
}));

rejects(()=>resolveSpecialMove({
    move:"Seismic Toss"
}));

rejects(()=>resolveSpecialMove({
    move:"Moonblast"
}));

console.log("Unsupported move protection: PASS");

console.log("=== DETERMINISTIC STRESS TEST ===");

let count=0;
const stressStart=performance.now();

for (let round=0;round<1250;round++) {
    for (let i=0;i<cases.length;i++) {
        equal(
            resolveSpecialMove(cases[i][0]),
            baselines[i]
        );

        count++;
    }
}

const elapsed=performance.now()-stressStart;

console.log(
    "Deterministic resolutions:",
    count+"/"+count
);

console.log(
    "Mean resolution ms:",
    (elapsed/count).toFixed(6)
);

console.log("Assertions:",assertions);
console.log("GEN4 SPECIAL MOVE POWER: PASS");
