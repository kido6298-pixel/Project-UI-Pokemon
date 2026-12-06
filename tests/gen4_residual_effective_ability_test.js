"use strict";

const assert = require("node:assert/strict");

const {
    resolveResidualEffectiveAbility
} = require("../src/gen4_residual_effective_ability");

let passed = 0;
let failed = 0;

function test(name, fn) {
    try {
        fn();
        passed++;
        console.log("PASS:", name);
    }
    catch (error) {
        failed++;
        console.log("FAIL:", name);
        console.log(error.stack);
    }
}

function check(input, expected) {
    const before = JSON.stringify(input);

    assert.equal(
        resolveResidualEffectiveAbility(input),
        expected
    );

    assert.equal(JSON.stringify(input), before);
}

const cases = [
    ["Shed Skin", {ability:"Shed Skin"}, "shedskin"],
    ["Speed Boost", {ability:"Speed Boost"}, "speedboost"],
    ["Bad Dreams", {ability:"Bad Dreams"}, "baddreams"],
    ["Magic Guard", {ability:"Magic Guard"}, "magicguard"],
    ["Torrent", {ability:"Torrent"}, "torrent"],

    ["Config only", {
        config:{ability:"Shed Skin"}
    }, "shedskin"],

    ["Normalized agreement", {
        ability:"Shed Skin",
        config:{ability:"shedskin"}
    }, "shedskin"],

    ["Ability conflict", {
        ability:"Shed Skin",
        config:{ability:"Speed Boost"}
    }, null],

    ["Ability unknown", {
        ability:"Shed Skin",
        abilityKnown:false
    }, null],

    ["Missing ability", {}, null],
    ["Empty ability", {ability:""}, null],
    ["Invalid ability", {ability:"invalidability"}, null],
    ["Numeric ability", {ability:123}, null],
    ["Later generation ability", {ability:"Multiscale"}, null],

    ["Null input", null, null],
    ["Undefined input", undefined, null],
    ["Primitive input", 1, null],

    ["Explicit unsuppressed", {
        ability:"Shed Skin",
        abilitySuppressed:false
    }, "shedskin"],

    ["Inactive Gastro Acid", {
        ability:"Speed Boost",
        gastroacid:false
    }, "speedboost"],

    ["Inactive volatile", {
        ability:"Bad Dreams",
        volatiles:{gastroacid:{active:false}}
    }, "baddreams"],

    ["Unknown suppression", {
        ability:"Shed Skin",
        abilitySuppressed:"unknown"
    }, null],

    ["Null suppression", {
        ability:"Shed Skin",
        abilitySuppressed:null
    }, null],

    ["Unknown volatile", {
        ability:"Speed Boost",
        volatiles:{gastroacid:{
            active:true,
            status:"unknown"
        }}
    }, null],

    ["Unknown flag evidence", {
        ability:"Bad Dreams",
        gastroacid:{
            active:false,
            known:false
        }
    }, null],

    ["Malformed volatile", {
        ability:"Bad Dreams",
        volatiles:{gastroacid:{}}
    }, null],

    ["Conflicting suppression", {
        ability:"Shed Skin",
        abilitySuppressed:true,
        gastroacid:false
    }, null],

    ["Conflicting volatile", {
        ability:"Speed Boost",
        gastroacid:true,
        volatiles:{gastroacid:{active:false}}
    }, null],

    ["Consistent inactive flags", {
        ability:"Bad Dreams",
        abilitySuppressed:false,
        gastroacid:false,
        volatiles:{gastroacid:{active:false}}
    }, "baddreams"]
];

for (const [name,input,expected] of cases) {
    test(name, () => check(input,expected));
}

const abilities = [
    ["Shed Skin","shedskin"],
    ["Speed Boost","speedboost"],
    ["Bad Dreams","baddreams"],
    ["Magic Guard","magicguard"]
];

const flagValues = [undefined,false,true];

let suppressionCases = 0;

for (const [ability,normalized] of abilities) {
    test("Suppression matrix: " + ability, () => {
        for (const a of flagValues) {
            for (const b of flagValues) {
                for (const c of flagValues) {
                    const input = {
                        ability,
                        abilitySuppressed:a,
                        gastroacid:b,
                        volatiles:{gastroacid:c}
                    };

                    const flags = [a,b,c];

                    if (
                        flags.includes(true) &&
                        flags.includes(false)
                    ) {
                        check(input,null);
                    }
                    else if (flags.includes(true)) {
                        const before = JSON.stringify(input);

                        const actual =
                            resolveResidualEffectiveAbility(input);

                        assert.equal(typeof actual,"string");
                        assert.equal(actual,"");
                        assert.equal(JSON.stringify(input),before);
                    }
                    else {
                        check(input,normalized);
                    }

                    suppressionCases++;
                }
            }
        }
    });
}

test("Structured active suppression", () => {
    for (const [ability] of abilities) {
        check({
            ability,
            abilitySuppressed:{active:true},
            gastroacid:{active:true},
            volatiles:{gastroacid:{active:true}}
        },"");
    }
});

test("Deterministic replay 300 times", () => {
    const input = {
        ability:"Shed Skin",
        config:{ability:"shedskin"},
        abilitySuppressed:false,
        volatiles:{gastroacid:{active:false}}
    };

    for (let i = 0; i < 300; i++) {
        check(input,"shedskin");
    }
});

test("Strict suppression inventory", () => {
    assert.equal(suppressionCases,108);
});

console.log("\n=== EFFECTIVE ABILITY TEST SUMMARY ===");
console.log("Passed:",passed);
console.log("Failed:",failed);
console.log("Total:",passed + failed);
console.log("Suppression combinations:",suppressionCases);
console.log("Deterministic evaluations: 300");
console.log("Validation scope: shared resolver contract");

if (failed || passed !== 35) {
    console.log("EFFECTIVE_ABILITY_TEST: HELD");
    process.exitCode = 1;
}
else {
    console.log("EFFECTIVE_ABILITY_TEST: PASS");
}
