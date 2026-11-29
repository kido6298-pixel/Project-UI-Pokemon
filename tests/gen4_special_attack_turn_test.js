"use strict";

const assert=require("node:assert/strict");

const {
    predictSpecialAttackTurn
}=require("../src/gen4_special_attack_turn");

const {
    evaluateAttackTurn
}=require("../src/attack_turn_fast");

const {
    gyroBallPower,
    hiddenPower
}=require("../src/gen4_special_move_power");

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
        ability:"Levitate",
        nature:"Brave",
        ivs:{
            hp:31,atk:31,def:31,
            spa:31,spd:31,spe:0
        }
    }),
    enemy:pokemon("Tyranitar",{
        ability:"Sand Stream"
    }),
    ownMove:"Gyro Ball",
    enemyMove:"Crunch"
};

const actualHP=hiddenPower(base.own.config.ivs);

assert.equal(actualHP.type,"Ice");
assert.equal(actualHP.basePower,64);

const conflictingType=
    actualHP.type==="Fire" ? "Ice" : "Fire";

assert.notEqual(conflictingType,actualHP.type);

console.log(
    "Hidden Power fixture:",
    JSON.stringify(actualHP)
);

console.log(
    "Conflicting type:",
    conflictingType
);

function variant(
    ownMove,
    enemyMove,
    ownOptions={},
    enemyOptions={},
    extra={}
){
    return {
        ...structuredClone(base),
        ownMove,
        enemyMove,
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
    ["simple_simple",
        variant("Earthquake","Crunch")],

    ["special_simple",
        variant("Gyro Ball","Crunch")],

    ["simple_special",
        variant("Earthquake","Low Kick")],

    ["special_special",
        variant("Gyro Ball","Low Kick")],

    ["grass_knot",
        variant("Grass Knot","Crunch")],

    ["hidden_power",
        variant("Hidden Power","Crunch")],

    ["hidden_power_typed",
        variant(
            "Hidden Power "+actualHP.type,
            "Crunch"
        )],

    ["hidden_power_compact",
        variant(
            "hiddenpower"+actualHP.type.toLowerCase(),
            "Crunch"
        )],

    ["enemy_hidden_power",
        variant("Earthquake","Hidden Power Dark")],

    ["seismic_toss",
        variant("Seismic Toss","Crunch")],

    ["night_shade",
        variant("Night Shade","Crunch")],

    ["dragon_rage",
        variant("Dragon Rage","Crunch")],

    ["sonic_boom",
        variant("Sonic Boom","Crunch")],

    ["enemy_gyro",
        variant("Earthquake","Gyro Ball")],

    ["both_gyro",
        variant("Gyro Ball","Gyro Ball")],

    ["own_paralysis",
        variant("Gyro Ball","Crunch",
            {status:"par"})],

    ["enemy_paralysis",
        variant("Gyro Ball","Crunch",
            {},{status:"par"})],

    ["trick_room",
        variant("Gyro Ball","Crunch",
            {},{},{trickRoom:true})],

    ["priority",
        variant("Bullet Punch","Low Kick")],

    ["quick_claw_active",
        variant("Gyro Ball","Crunch",
            {item:"Quick Claw"},{},
            {ownActivation:"active"})],

    ["quick_claw_inactive",
        variant("Gyro Ball","Crunch",
            {item:"Quick Claw"},{},
            {ownActivation:"inactive"})],

    ["lagging_tail",
        variant("Gyro Ball","Crunch",
            {},{item:"Lagging Tail"})],

    ["own_tailwind",
        variant("Gyro Ball","Crunch",
            {},{},
            {ownSpeedContext:{tailwind:true}})],

    ["enemy_tailwind",
        variant("Gyro Ball","Crunch",
            {},{},
            {enemySpeedContext:{tailwind:true}})],

    ["own_ko",
        variant("Gyro Ball","Crunch",
            {curHP:1})],

    ["enemy_ko",
        variant("Seismic Toss","Crunch",
            {},{curHP:1},
            {trickRoom:true})],

    ["burned",
        variant("Gyro Ball","Crunch",
            {status:"brn"})],

    ["speed_tie",
        {
            own:pokemon("Bronzong"),
            enemy:pokemon("Bronzong"),
            ownMove:"Gyro Ball",
            enemyMove:"Gyro Ball"
        }],

    ["fixed_immunity",
        {
            ...base,
            enemy:pokemon("Gengar"),
            ownMove:"Seismic Toss",
            enemyMove:"Shadow Ball"
        }],

    ["inaccurate_attack",
        variant("Stone Edge","Sonic Boom")],

    ["explicit_residual",
        variant("Seismic Toss","Crunch",
            {status:"brn"},{curHP:1},{
                trickRoom:true,
                residualContext:{
                    ownBench:0,
                    enemyBench:0
                }
            })]
];

const results=new Map();

function check(input,result){
    assert.equal(result.status,"evaluated");
    assert.equal(result.turnOutcomeCalculated,true);
    assert.equal(result.diagnosticOnly,true);
    assert.equal(result.executionAuthorized,false);
    assert.equal(result.formalEvidenceAuthorized,false);
    assert.equal(result.productionSelectionAuthorized,false);

    assert.ok(
        Math.abs(result.probabilitySum-1)<1e-9
    );

    for(const outcome of result.outcomes){
        assert.ok(
            Number.isFinite(outcome.probability) &&
            outcome.probability>=0
        );

        assert.ok(
            Number.isSafeInteger(outcome.ownHP) &&
            outcome.ownHP>=0 &&
            outcome.ownHP<=result.incoming.currentHP
        );

        assert.ok(
            Number.isSafeInteger(outcome.enemyHP) &&
            outcome.enemyHP>=0 &&
            outcome.enemyHP<=result.outgoing.currentHP
        );
    }

    for(const [damage,a,d] of [
        [
            result.outgoing,
            result.order.attackerSpeed,
            result.order.defenderSpeed
        ],
        [
            result.incoming,
            result.order.defenderSpeed,
            result.order.attackerSpeed
        ]
    ]){
        if(damage.effectiveSpeeds){
            assert.equal(
                damage.basePower,
                gyroBallPower(a,d)
            );

            assert.deepEqual(
                damage.effectiveSpeeds,
                {own:a,enemy:d}
            );
        }
    }

    const sum=result.outcomes.reduce(
        (total,item)=>total+item.probability,0
    );

    assert.ok(Math.abs(sum-1)<1e-9);

    const ownKO=result.outcomes
        .filter(item=>item.ownHP===0)
        .reduce(
            (total,item)=>total+item.probability,0
        );

    const enemyKO=result.outcomes
        .filter(item=>item.enemyHP===0)
        .reduce(
            (total,item)=>total+item.probability,0
        );

    assert.ok(
        Math.abs(ownKO-result.ownKOChance)<1e-9
    );

    assert.ok(
        Math.abs(enemyKO-result.enemyKOChance)<1e-9
    );
}

for(const [label,input] of cases){
    const before=structuredClone(input);
    const result=predictSpecialAttackTurn(input);

    check(input,result);

    assert.deepEqual(input,before);
    results.set(label,result);

    console.log(
        `${label}: PASS `+
        `first=${result.order.firstChance} `+
        `outcomes=${result.outcomes.length}`
    );
}

for(const label of [
    "simple_simple",
    "special_simple",
    "simple_special",
    "special_special"
]){
    assert.equal(
        results.get(label).attackCombination,
        label
    );
}

const normal=results.get("special_simple");
const reversed=results.get("trick_room");

assert.equal(
    normal.outgoing.basePower,
    reversed.outgoing.basePower
);

assert.equal(
    normal.order.firstChance+
    reversed.order.firstChance,
    1
);

assert.equal(
    results.get("priority").order.firstChance,1
);

assert.equal(
    results.get("quick_claw_active")
        .order.firstChance,1
);

assert.equal(
    results.get("quick_claw_inactive")
        .order.firstChance,
    normal.order.firstChance
);

assert.equal(
    results.get("lagging_tail")
        .order.firstChance,1
);

assert.equal(
    results.get("speed_tie")
        .order.firstChance,0.5
);

assert.equal(
    results.get("fixed_immunity")
        .outgoing.zeroDamage,true
);

assert.equal(
    results.get("own_ko").ownKOChance,1
);

assert.equal(
    results.get("enemy_ko").enemyKOChance,1
);

assert.equal(
    results.get("enemy_ko").expectedOwnHP,
    results.get("enemy_ko").incoming.currentHP
);

assert.equal(
    results.get("explicit_residual").expectedOwnHP,
    results.get("explicit_residual").incoming.currentHP
);

const genericHP=results.get("hidden_power");

for(const label of [
    "hidden_power_typed",
    "hidden_power_compact"
]){
    const result=results.get(label);

    assert.equal(
        result.outgoing.type,
        actualHP.type
    );

    assert.equal(
        result.outgoing.basePower,
        actualHP.basePower
    );

    assert.deepEqual(
        result.outgoing.rolls,
        genericHP.outgoing.rolls
    );

    assert.deepEqual(
        result.outcomes,
        genericHP.outcomes
    );
}

assert.equal(
    results.get("enemy_hidden_power").incoming.type,
    "Dark"
);

console.log("Hidden Power typed compatibility: PASS");
console.log("Action order mechanics: PASS");
console.log("KO action cancellation: PASS");
console.log("Explicit residual context: PASS");

const reference=evaluateAttackTurn({
    own:{
        species:base.own.species,
        currentHP:normal.incoming.currentHP,
        maxHP:normal.incoming.maxHP,
        ability:base.own.config.ability
    },
    enemy:{
        species:base.enemy.species,
        currentHP:normal.outgoing.currentHP,
        maxHP:normal.outgoing.maxHP,
        ability:base.enemy.config.ability
    },
    ownRolls:normal.outgoing.rolls,
    enemyRolls:normal.incoming.rolls,
    ownAccuracy:1,
    enemyAccuracy:1,
    firstChance:normal.order.firstChance
});

assert.deepEqual(
    normal.outcomes,
    reference.outcomes
);

console.log("Direct turn engine comparison: PASS");

const heldCases=[
    [
        "explosion",
        variant("Explosion","Crunch"),
        "unsupported_move"
    ],
    [
        "protect",
        variant("Gyro Ball","Protect"),
        "unsupported_move"
    ],
    [
        "counter",
        variant("Counter","Crunch"),
        "unsupported_move"
    ],
    [
        "unknown_quick_claw",
        variant("Gyro Ball","Crunch",
            {item:"Quick Claw"}),
        "unresolved_action_order"
    ],
    [
        "unknown_custap",
        variant("Gyro Ball","Crunch",
            {},{item:"Custap Berry"}),
        "unresolved_action_order"
    ],
    [
        "dual_activation",
        variant("Gyro Ball","Crunch",
            {item:"Quick Claw"},
            {item:"Quick Claw"},{
                ownActivation:"active",
                enemyActivation:"active"
            }),
        "unresolved_action_order"
    ]
];

for(const [label,input,reason] of heldCases){
    const result=predictSpecialAttackTurn(input);

    assert.equal(result.status,"held",label);
    assert.equal(result.reason,reason,label);
    assert.equal(result.turnOutcomeCalculated,false);
    assert.equal(result.executionAuthorized,false);
    assert.equal(result.formalEvidenceAuthorized,false);
    assert.equal(result.outcomes,undefined);

    console.log("Held "+label+": PASS");
}

console.log(
    `Held cases: ${heldCases.length}/${heldCases.length}`
);

const invalid=[
    ["null_input",null,/Invalid turn input/],

    ["calculation_override",
        {...base,calculations:{}},
        /External calculation override/],

    ["order_override",
        {...base,firstChance:1},
        /External calculation override/],

    ["speed_override",
        {...base,effectiveSpeeds:{own:1,enemy:999}},
        /External calculation override/],

    ["damage_override",
        {...base,ownRolls:[999]},
        /External calculation override/],

    ["invalid_trick_room",
        {...base,trickRoom:"yes"},
        /Invalid Trick Room/],

    ["invalid_activation",
        {...base,ownActivation:"maybe"},
        /Invalid activation/],

    ["invalid_tailwind",
        {...base,ownSpeedContext:{tailwind:"yes"}},
        /Invalid speed flag/],

    ["invalid_speed_context",
        {...base,ownSpeedContext:{baseSpeed:999}},
        /Unsupported speed context/],

    ["null_field",
        {...base,attackField:null},
        /Invalid field/],

    ["weather_conflict",
        {...base,attackField:{weather:"Rain"},
            defenseField:{weather:"Sun"}},
        /Conflicting weather contexts/],

    ["own_hidden_power_conflict",
        variant(
            "Hidden Power "+conflictingType,
            "Crunch"
        ),
        /Hidden Power type conflicts with IVs/],

    ["compact_hidden_power_conflict",
        variant(
            "hiddenpower"+conflictingType.toLowerCase(),
            "Crunch"
        ),
        /Hidden Power type conflicts with IVs/],

    ["enemy_hidden_power_conflict",
        variant("Earthquake","Hidden Power Ice"),
        /Hidden Power type conflicts with IVs/],

    ["invalid_hp",
        variant("Gyro Ball","Crunch",{curHP:-1}),
        /Invalid current HP/],

    ["invalid_level",
        variant("Gyro Ball","Crunch",{level:0}),
        /Invalid level/]
];

for(const [label,input,expected] of invalid){
    assert.throws(
        ()=>predictSpecialAttackTurn(input),
        expected,
        label
    );

    console.log("Rejected "+label+": PASS");
}

console.log(
    `Invalid inputs: ${invalid.length}/${invalid.length}`
);

const changed=predictSpecialAttackTurn(base);

changed.outcomes.length=0;
changed.outgoing.rolls.length=0;

assert.deepEqual(
    predictSpecialAttackTurn(base),
    normal
);

console.log("Mutation isolation: PASS");

const start=performance.now();

let count=0;

for(let round=0;round<100;round++){
    for(const [label,input] of cases){
        assert.deepEqual(
            predictSpecialAttackTurn(input),
            results.get(label),
            label
        );

        count++;
    }
}

assert.equal(count,3100);

console.log("Turn integration cases:",cases.length);
console.log(`Deterministic evaluations: ${count}/${count}`);
console.log(
    "Mean evaluation ms:",
    ((performance.now()-start)/count).toFixed(6)
);

console.log("GEN4 SPECIAL ATTACK TURN R3: PASS");
