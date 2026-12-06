"use strict";

const assert = require("node:assert/strict");

const {
    resolveResidualEffectiveAbility
} = require("../src/gen4_residual_effective_ability");

const {
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
} = require("../src/gen4_residual_item_event");

const {
    createOrbResidualEvents,
    resolveOrbResidualEvent
} = require("../src/gen4_residual_orb_event");

const order = ["own","enemy"];

const itemEvent =
    createHeldItemResidualEvents(order)[0];

const orbEvent =
    createOrbResidualEvents(order)[0];

let helperChecks = 0;
let adapterChecks = 0;
let heldChecks = 0;
let immutabilityChecks = 0;

function checkHelper(extra,expected) {
    const input = {
        ability:"Klutz",
        ...extra
    };

    const original = structuredClone(input);

    assert.equal(
        resolveResidualEffectiveAbility(input),
        expected
    );

    assert.deepEqual(input,original);

    helperChecks++;
    immutabilityChecks++;
}

checkHelper({},"klutz");
checkHelper({abilitySuppressed:false},"klutz");
checkHelper({abilitySuppressed:true},"");
checkHelper({gastroacid:true},"");
checkHelper({volatiles:{gastroacid:true}},"");

checkHelper({
    volatiles:{
        gastroacid:{active:true}
    }
},"");

checkHelper({
    abilitySuppressed:true,
    gastroacid:true,
    volatiles:{gastroacid:true}
},"");

checkHelper({
    abilitySuppressed:false,
    gastroacid:true
},null);

checkHelper({
    abilitySuppressed:true,
    volatiles:{gastroacid:false}
},null);

checkHelper({
    abilitySuppressed:true,
    abilityKnown:false
},null);

checkHelper({
    config:{ability:"Torrent"}
},null);

checkHelper({ability:"notanability"},null);
checkHelper({ability:"Multiscale"},null);

for (const value of [
    null,"unknown",0,1,{},[]
]) {
    checkHelper({
        abilitySuppressed:value
    },null);

    checkHelper({
        gastroacid:value
    },null);

    checkHelper({
        volatiles:{gastroacid:value}
    },null);
}

function pokemon(extra={}) {
    return {
        species:"Blastoise",
        memberId:"own-1",
        currentHP:60,
        maxHP:154,
        baseMaxHP:154,
        types:["Water"],
        item:"",
        ability:"Torrent",
        nature:"Hardy",
        itemSuppressed:false,
        embargo:false,
        status:"",
        toxicCounter:0,
        sleepState:null,
        active:true,
        activeTurns:2,
        fainted:false,
        volatiles:{},
        ...extra
    };
}

function fixture(extra) {
    return {
        own:pokemon(extra),
        enemy:pokemon({
            memberId:"enemy-1",
            currentHP:154
        }),
        field:{
            weather:"none",
            weatherSuppressed:false
        }
    };
}

function evaluate(item,extra) {
    const state = fixture({
        item,
        ...extra
    });

    const original = structuredClone(state);

    const result = item.endsWith("orb")
        ? resolveOrbResidualEvent({
            event:orbEvent,
            state
        })
        : resolveHeldItemResidualEvent({
            event:itemEvent,
            state
        });

    assert.deepEqual(state,original);
    immutabilityChecks++;

    return result;
}

for (const item of [
    "leftovers",
    "blacksludge",
    "flameorb",
    "toxicorb"
]) {
    for (const ability of [
        "Torrent",
        "Klutz",
        "Magic Guard",
        "Water Veil",
        "Immunity"
    ]) {
        for (const suppressed of [false,true]) {
            for (const embargo of [false,true]) {
                for (const itemSuppressed of [
                    false,true
                ]) {
                    const result = evaluate(item,{
                        ability,
                        abilitySuppressed:suppressed,
                        embargo,
                        itemSuppressed
                    });

                    assert.equal(
                        result.status,
                        "evaluated",
                        JSON.stringify(result)
                    );

                    assert.equal(
                        result.outcomes.length,1
                    );

                    const outcome =
                        result.outcomes[0];

                    assert.equal(
                        outcome.probability,1
                    );

                    const p = outcome.state.own;

                    const effectiveAbility =
                        suppressed ? "" : ability;

                    const blocked =
                        embargo ||
                        itemSuppressed ||
                        effectiveAbility === "Klutz";

                    let hp = 60;
                    let status = "";

                    if (!blocked) {
                        if (item === "leftovers") {
                            hp += 9;
                        }

                        if (
                            item === "blacksludge" &&
                            effectiveAbility !==
                                "Magic Guard"
                        ) {
                            hp -= 19;
                        }

                        if (
                            item === "flameorb" &&
                            effectiveAbility !==
                                "Water Veil"
                        ) {
                            status = "brn";
                        }

                        if (
                            item === "toxicorb" &&
                            effectiveAbility !==
                                "Immunity"
                        ) {
                            status = "tox";
                        }
                    }

                    assert.equal(p.currentHP,hp);
                    assert.equal(p.status,status);
                    assert.equal(p.item,item);
                    assert.equal(p.ability,ability);

                    assert.equal(
                        p.abilitySuppressed,
                        suppressed
                    );

                    assert.equal(
                        p.embargo,embargo
                    );

                    assert.equal(
                        p.itemSuppressed,
                        itemSuppressed
                    );

                    adapterChecks++;
                }
            }
        }
    }

    for (const extra of [
        {abilitySuppressed:null},
        {abilitySuppressed:"unknown"},
        {abilityKnown:false},
        {
            abilitySuppressed:false,
            gastroacid:true
        },
        {
            abilitySuppressed:true,
            volatiles:{gastroacid:false}
        },
        {
            ability:"Klutz",
            config:{ability:"Torrent"}
        }
    ]) {
        const result = evaluate(item,extra);

        assert.equal(result.status,"held");

        heldChecks++;
    }
}

assert.equal(helperChecks,31);
assert.equal(adapterChecks,160);
assert.equal(heldChecks,24);
assert.equal(immutabilityChecks,215);

console.log("Effective ability checks: 31/31 PASS");
console.log("Residual adapter checks: 160/160 PASS");
console.log("Unknown/conflicting evidence holds: 24/24 PASS");
console.log("Input immutability: 215/215 PASS");
console.log("RESIDUAL_ABILITY_SUPPRESSION_TEST: PASS");
