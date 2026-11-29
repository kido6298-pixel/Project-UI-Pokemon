"use strict";

const assert=require("node:assert/strict");
const {performance}=require("node:perf_hooks");

const {
    Generations,
    Pokemon,
    Move,
    Field,
    calculate
}=require("@smogon/calc");

const {
    gyroBallPower,
    hiddenPower,
    resolveSpecialMove
}=require("../src/gen4_special_move_power");

const {
    predictSpecialDamage
}=require("../src/gen4_special_move_damage");

const gen=Generations.get(4);

const all31={
    hp:31,atk:31,def:31,
    spa:31,spd:31,spe:31
};

const cases=[];

function config(species,options={}) {
    return {
        species,
        config:{
            level:50,
            nature:"Hardy",
            ivs:{...all31},
            evs:{
                hp:0,atk:0,def:0,
                spa:0,spd:0,spe:0
            },
            ...options
        }
    };
}

function direct(
    own,enemy,move,
    options={},field={}
) {
    const result=calculate(
        gen,
        new Pokemon(gen,own.species,own.config),
        new Pokemon(gen,enemy.species,enemy.config),
        new Move(gen,move,options),
        new Field(field)
    );

    return Array.isArray(result.damage)
        ? result.damage
        : [result.damage];
}

function verify(input,expected) {
    const before=structuredClone(input);
    const result=predictSpecialDamage(input);

    assert.equal(result.status,"evaluated");
    assert.equal(result.damageCalculated,true);
    assert.equal(result.turnOutcomeCalculated,false);
    assert.equal(result.executionAuthorized,false);
    assert.equal(result.formalEvidenceAuthorized,false);
    assert.equal(result.diagnosticOnly,true);

    assert.deepEqual(result.rolls,expected);

    assert.deepEqual(
        result.hpLossRolls,
        expected.map(value=>
            Math.min(result.currentHP,value)
        )
    );

    assert.equal(
        result.koChanceOnHit,
        expected.filter(value=>
            value>=result.currentHP
        ).length/expected.length
    );

    assert.equal(
        result.zeroDamage,
        expected.every(value=>value===0)
    );

    assert.equal(
        result.minDamage,
        Math.min(...expected)
    );

    assert.equal(
        result.maxDamage,
        Math.max(...expected)
    );

    assert.deepEqual(input,before);

    cases.push({
        input:structuredClone(input),
        expected:structuredClone(result)
    });

    return result;
}

let rejectionCount=0;

function rejects(label,fn,pattern) {
    assert.throws(fn,pattern,label);

    rejectionCount++;

    console.log(`Rejected: ${label}`);
}

console.log("=== ROOT CAUSE REGRESSION ===");

const dark=resolveSpecialMove({
    move:"Hidden Power Dark",
    ivs:all31
});

assert.equal(dark.type,"Dark");
assert.equal(dark.basePower,70);

rejects(
    "power module typed Ice with Dark IVs",
    ()=>resolveSpecialMove({
        move:"Hidden Power Ice",
        ivs:all31
    }),
    /conflicts with IVs/
);

rejects(
    "power module compact typed Ice with Dark IVs",
    ()=>resolveSpecialMove({
        move:"hiddenpowerice",
        ivs:all31
    }),
    /conflicts with IVs/
);

const iceIVs={
    ...all31,
    atk:30,
    def:30
};

assert.equal(
    resolveSpecialMove({
        move:"Hidden Power Ice",
        ivs:iceIVs
    }).type,
    "Ice"
);

console.log("Root cause regression: PASS");

console.log("=== ALL HIDDEN POWER TYPE BINDINGS ===");

const types=new Map();
const stats=["hp","atk","def","spe","spa","spd"];

for (let mask=0;mask<64;mask++) {
    const ivs={};

    stats.forEach((stat,index)=>{
        ivs[stat]=30+((mask>>index)&1);
    });

    const hp=hiddenPower(ivs);

    if (!types.has(hp.type)) {
        types.set(hp.type,ivs);
    }
}

assert.equal(types.size,16);

let typeMatches=0;
let typeConflicts=0;

for (const [actualType,ivs] of types) {
    for (const requestedType of types.keys()) {
        const input={
            move:`Hidden Power ${requestedType}`,
            ivs
        };

        if (requestedType===actualType) {
            const result=resolveSpecialMove(input);

            assert.equal(result.type,actualType);
            assert.equal(result.basePower,70);

            typeMatches++;

        } else {
            assert.throws(
                ()=>resolveSpecialMove(input),
                /conflicts with IVs/
            );

            typeConflicts++;
        }
    }
}

assert.equal(typeMatches,16);
assert.equal(typeConflicts,240);

console.log(
    `Valid typed combinations: ${typeMatches}/16`
);

console.log(
    `Conflicting typed combinations: ${typeConflicts}/240`
);

console.log("=== GYRO BALL DAMAGE ===");

let gyroCount=0;

for (const species of [
    "Snorlax",
    "Tyranitar",
    "Garchomp",
    "Jolteon",
    "Heatran",
    "Bronzong"
]) {
    for (const speeds of [
        {own:40,enemy:60},
        {own:40,enemy:160},
        {own:40,enemy:240},
        {own:160,enemy:40}
    ]) {
        const own=config("Bronzong",{
            nature:"Brave",
            ability:"Levitate",
            ivs:{...all31,spe:0},
            evs:{hp:252,atk:252}
        });

        const enemy=config(species);

        const bp=gyroBallPower(
            speeds.own,speeds.enemy
        );

        const expected=direct(
            own,
            enemy,
            "Iron Head",
            {overrides:{basePower:bp}}
        );

        const result=verify({
            own,
            enemy,
            move:"Gyro Ball",
            effectiveSpeeds:speeds
        },expected);

        assert.equal(result.moveName,"Gyro Ball");
        assert.equal(result.basePower,bp);
        assert.equal(result.type,"Steel");

        gyroCount++;
    }
}

assert.equal(gyroCount,24);

console.log(
    `Gyro Ball cases: ${gyroCount}/24`
);

console.log("=== WEIGHT DEPENDENT DAMAGE ===");

let weightCount=0;

for (const species of [
    "Diglett",
    "Pikachu",
    "Breloom",
    "Gengar",
    "Suicune",
    "Tyranitar",
    "Snorlax",
    "Metagross"
]) {
    for (const move of [
        "Grass Knot",
        "Low Kick"
    ]) {
        const own=config("Infernape");
        const enemy=config(species);

        verify(
            {own,enemy,move},
            direct(own,enemy,move)
        );

        weightCount++;
    }
}

assert.equal(weightCount,16);

console.log(
    `Weight move cases: ${weightCount}/16`
);

console.log("=== HIDDEN POWER DAMAGE ===");

const hiddenCases=[
    {
        ivs:iceIVs,
        type:"Ice",
        bp:70
    },
    {
        ivs:{...all31},
        type:"Dark",
        bp:70
    },
    {
        ivs:{
            hp:30,atk:30,def:30,
            spa:30,spd:30,spe:30
        },
        type:"Fighting",
        bp:70
    },
    {
        ivs:{
            hp:0,atk:0,def:0,
            spa:0,spd:0,spe:0
        },
        type:"Fighting",
        bp:30
    },
    {
        ivs:{
            hp:31,atk:30,def:30,
            spa:29,spd:29,spe:29
        },
        type:"Ice",
        bp:34
    }
];

let hiddenCount=0;

for (const item of hiddenCases) {
    for (const species of [
        "Garchomp",
        "Gengar",
        "Tyranitar",
        "Metagross"
    ]) {
        const own=config("Zapdos",{
            nature:"Timid",
            ivs:item.ivs,
            evs:{spa:252,spe:252}
        });

        const enemy=config(species);

        const result=verify({
            own,
            enemy,
            move:"Hidden Power"
        },direct(
            own,
            enemy,
            `Hidden Power ${item.type}`,
            {
                overrides:{
                    basePower:item.bp,
                    type:item.type
                }
            }
        ));

        assert.equal(result.type,item.type);
        assert.equal(result.basePower,item.bp);
        assert.equal(
            result.damageCategory,"Special"
        );

        const typed=predictSpecialDamage({
            own,
            enemy,
            move:`Hidden Power ${item.type}`
        });

        assert.deepEqual(
            typed.rolls,
            result.rolls
        );

        assert.equal(
            typed.type,
            result.type
        );

        hiddenCount++;
    }
}

assert.equal(hiddenCount,20);

console.log(
    `Hidden Power cases: ${hiddenCount}/20`
);

console.log("=== FIXED DAMAGE AND IMMUNITY ===");

const fixedCases=[
    ["Seismic Toss","Snorlax",50],
    ["Seismic Toss","Gengar",0],
    ["Seismic Toss","Tyranitar",50],
    ["Night Shade","Garchomp",50],
    ["Night Shade","Snorlax",0],
    ["Night Shade","Tyranitar",50],
    ["Dragon Rage","Garchomp",40],
    ["Dragon Rage","Metagross",40],
    ["Sonic Boom","Garchomp",20],
    ["Sonic Boom","Gengar",0],
    ["Sonic Boom","Metagross",20]
];

for (const [move,species,damage] of fixedCases) {
    const result=verify({
        own:config("Bronzong"),
        enemy:config(species),
        move
    },[damage]);

    assert.equal(result.minDamage,damage);
    assert.equal(result.maxDamage,damage);
}

console.log("Fixed damage cases: 11/11");

console.log("=== LOW HP CLAMPING ===");

for (const [move,damage] of [
    ["Seismic Toss",50],
    ["Night Shade",50],
    ["Dragon Rage",40],
    ["Sonic Boom",20]
]) {
    const result=verify({
        own:config("Bronzong"),
        enemy:config("Garchomp",{curHP:1}),
        move
    },[damage]);

    assert.equal(result.currentHP,1);
    assert.equal(result.maxHPLoss,1);
    assert.equal(result.koChanceOnHit,1);
}

console.log("Low HP clamping: 4/4 PASS");

console.log("=== FIELD AND ABILITY MODIFIERS ===");

let modifierCount=0;

for (const scenario of [
    {
        own:config("Bronzong",{status:"brn"}),
        enemy:config("Tyranitar"),
        field:{}
    },
    {
        own:config("Bronzong",{
            item:"Choice Band"
        }),
        enemy:config("Garchomp"),
        field:{}
    },
    {
        own:config("Bronzong"),
        enemy:config("Heatran"),
        field:{
            defenderSide:{isReflect:true}
        }
    },
    {
        own:config("Bronzong",{
            boosts:{atk:2}
        }),
        enemy:config("Snorlax"),
        field:{}
    }
]) {
    const speeds={own:40,enemy:160};

    const bp=gyroBallPower(
        speeds.own,speeds.enemy
    );

    verify({
        ...scenario,
        move:"Gyro Ball",
        effectiveSpeeds:speeds
    },direct(
        scenario.own,
        scenario.enemy,
        "Iron Head",
        {overrides:{basePower:bp}},
        scenario.field
    ));

    modifierCount++;
}

assert.equal(modifierCount,4);

console.log(
    `Modifier cases: ${modifierCount}/4`
);

console.log("=== UNSUPPORTED MOVES ===");

for (const move of [
    "Explosion",
    "Pursuit",
    "Sucker Punch",
    "Counter",
    "Earthquake",
    "Protect"
]) {
    const result=predictSpecialDamage({move});

    assert.equal(result.status,"unsupported");
    assert.equal(result.executionAuthorized,false);
    assert.equal(result.formalEvidenceAuthorized,false);
}

console.log("Unsupported moves: 6/6 PASS");

console.log("=== NAMED INVALID INPUT TESTS ===");

const base={
    own:config("Bronzong"),
    enemy:config("Garchomp")
};

rejects(
    "null input",
    ()=>predictSpecialDamage(null),
    /Invalid damage input/
);

rejects(
    "missing Gyro Ball speeds",
    ()=>predictSpecialDamage({
        ...base,
        move:"Gyro Ball"
    }),
    /Invalid own speed/
);

rejects(
    "zero Gyro Ball speed",
    ()=>predictSpecialDamage({
        ...base,
        move:"Gyro Ball",
        effectiveSpeeds:{own:0,enemy:100}
    }),
    /Invalid own speed/
);

rejects(
    "empty Hidden Power IVs",
    ()=>predictSpecialDamage({
        ...base,
        move:"Hidden Power",
        own:config("Zapdos",{ivs:{}})
    }),
    /Invalid hp IV/
);

rejects(
    "Hidden Power Ice with Dark IVs",
    ()=>predictSpecialDamage({
        ...base,
        move:"Hidden Power Ice"
    }),
    /conflicts with IVs/
);

rejects(
    "Hidden Power Fire with Dark IVs",
    ()=>predictSpecialDamage({
        ...base,
        move:"Hidden Power Fire"
    }),
    /conflicts with IVs/
);

for (const hp of [
    -100,-1,0,999,1.5,
    NaN,Infinity,"50",null
]) {
    rejects(
        `invalid enemy HP ${String(hp)}`,
        ()=>predictSpecialDamage({
            ...base,
            move:"Seismic Toss",
            enemy:config("Garchomp",{curHP:hp})
        }),
        /Invalid defender current HP/
    );
}

rejects(
    "HP exceeds species maximum",
    ()=>predictSpecialDamage({
        ...base,
        move:"Seismic Toss",
        enemy:config("Garchomp",{curHP:714})
    }),
    /Invalid defender current HP|Unresolved defender HP/
);

rejects(
    "fainted attacker",
    ()=>predictSpecialDamage({
        ...base,
        move:"Seismic Toss",
        own:config("Bronzong",{curHP:0})
    }),
    /Invalid attacker current HP/
);

for (const level of [0,-1,101,1.5]) {
    rejects(
        `invalid level ${level}`,
        ()=>predictSpecialDamage({
            ...base,
            move:"Seismic Toss",
            own:config("Bronzong",{level})
        }),
        /Invalid attacker level/
    );
}

rejects(
    "IV exceeds maximum",
    ()=>predictSpecialDamage({
        ...base,
        move:"Hidden Power",
        own:config("Zapdos",{
            ivs:{...all31,atk:32}
        })
    }),
    /Invalid attacker atk IV/
);

rejects(
    "negative IV",
    ()=>predictSpecialDamage({
        ...base,
        move:"Hidden Power",
        own:config("Zapdos",{
            ivs:{...all31,atk:-1}
        })
    }),
    /Invalid attacker atk IV/
);

rejects(
    "EV exceeds maximum",
    ()=>predictSpecialDamage({
        ...base,
        move:"Seismic Toss",
        own:config("Bronzong",{
            evs:{atk:256}
        })
    }),
    /Invalid attacker atk EV/
);

rejects(
    "total EVs exceed maximum",
    ()=>predictSpecialDamage({
        ...base,
        move:"Seismic Toss",
        own:config("Bronzong",{
            evs:{hp:252,atk:252,def:252}
        })
    }),
    /Invalid attacker total EVs/
);

rejects(
    "boost exceeds maximum",
    ()=>predictSpecialDamage({
        ...base,
        move:"Seismic Toss",
        own:config("Bronzong",{
            boosts:{atk:7}
        })
    }),
    /Invalid attacker atk boost/
);

rejects(
    "unknown species",
    ()=>predictSpecialDamage({
        ...base,
        move:"Seismic Toss",
        enemy:config("Not a Pokemon")
    }),
    /Invalid Gen 4 defender species/
);

rejects(
    "future generation species",
    ()=>predictSpecialDamage({
        ...base,
        move:"Seismic Toss",
        enemy:config("Greninja")
    }),
    /Invalid Gen 4 defender species/
);

rejects(
    "null field",
    ()=>predictSpecialDamage({
        ...base,
        move:"Seismic Toss",
        field:null
    }),
    /Invalid field/
);

console.log(
    `Named rejection tests: ${rejectionCount}/${rejectionCount}`
);

console.log("=== MUTATION ISOLATION ===");

const sample=cases[0];

const changed=predictSpecialDamage(
    sample.input
);

changed.rolls.length=0;
changed.hpLossRolls.push(999);

assert.deepEqual(
    predictSpecialDamage(sample.input),
    sample.expected
);

console.log("Mutation isolation: PASS");

console.log("=== DETERMINISTIC STRESS TEST ===");

assert.equal(cases.length,79);

let count=0;
const start=performance.now();

for (let round=0;round<100;round++) {
    for (const item of cases) {
        assert.deepEqual(
            predictSpecialDamage(item.input),
            item.expected
        );

        count++;
    }
}

const elapsed=performance.now()-start;

assert.equal(count,7900);

console.log("Real damage cases:",cases.length);
console.log(`Deterministic evaluations: ${count}/7900`);
console.log("Elapsed ms:",elapsed.toFixed(3));
console.log("Mean ms:",(elapsed/count).toFixed(6));

console.log("GEN4 SPECIAL MOVE DAMAGE R3: PASS");
