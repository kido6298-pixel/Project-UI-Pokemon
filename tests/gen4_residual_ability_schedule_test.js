"use strict";

const assert = require("node:assert/strict");

const {
    collectAbilityResidualEvents,
    evaluateAbilityResidualSchedule
} = require("../src/gen4_residual_ability_schedule");

const {
    createStatusResidualEvents,
    resolveStatusResidualEvent
} = require("../src/gen4_residual_status_event");

let passed = 0;
let failed = 0;

function test(name,fn) {
    try {
        fn();
        passed++;
    }
    catch (error) {
        failed++;
        console.log("FAIL:",name);
        console.log(error.stack);
    }
}

function pokemon(ability,extra = {}) {
    return {
        species:"Blastoise",
        ability,
        abilitySuppressed:false,
        currentHP:154,
        maxHP:154,
        baseMaxHP:154,
        status:"",
        active:true,
        activeTurns:1,
        fainted:false,
        toxicCounter:0,
        sleepState:null,
        boosts:{
            atk:0,def:0,spa:0,spd:0,spe:0,
            accuracy:0,evasion:0
        },
        ...extra
    };
}

function state(own = {},enemy = {}) {
    return {
        own:pokemon("Shed Skin",own),
        enemy:pokemon("Torrent",enemy),
        field:{}
    };
}

function input(s,extra = {}) {
    const collected = collectAbilityResidualEvents(s);
    const metadata = {};

    if (collected.status === "evaluated") {
        for (const event of collected.events) {
            metadata[event.id] = {
                priority:0,
                effectOrder:0
            };
        }
    }

    return {
        state:s,
        ownBench:0,
        enemyBench:0,
        baseEvents:[],
        abilityMetadata:metadata,
        speeds:{own:100,enemy:100},
        trickRoom:false,
        speedEvidenceConfirmed:true,
        handlerMetadataConfirmed:true,
        coverageConfirmed:true,
        maxBranches:1000,
        ...extra
    };
}

function run(i,resolver = () => {
    throw new Error("Unexpected base event");
}) {
    const before = JSON.stringify(i);
    const result = evaluateAbilityResidualSchedule(i,resolver);

    assert.equal(JSON.stringify(i),before);

    if (result.status === "evaluated") {
        assert.ok(Math.abs(result.probabilitySum-1)<1e-9);
        assert.equal(result.diagnosticOnly,true);
        assert.equal(result.executionAuthorized,false);
        assert.equal(result.productionSelectionAuthorized,false);
    }

    return result;
}

function evaluated(r) {
    assert.equal(r.status,"evaluated",JSON.stringify(r));
    return r;
}

function expectHeld(r) {
    assert.equal(r.status,"held");
}

function collect(s) {
    return evaluated(collectAbilityResidualEvents(s));
}

for (const side of ["own","enemy"]) {
    for (const [ability,prefix] of [
        ["Shed Skin","shed_skin"],
        ["Speed Boost","speed_boost"],
        ["Bad Dreams","bad_dreams"]
    ]) {
        test("Register "+side+" "+ability,() => {
            const s = state(
                {ability:"Torrent"},
                {ability:"Torrent"}
            );

            s[side].ability = ability;

            assert.deepEqual(
                collect(s).events.map(e => e.id),
                [prefix+"_residual_"+side]
            );
        });

        test("Suppress "+side+" "+ability,() => {
            const s = state(
                {ability:"Torrent"},
                {ability:"Torrent"}
            );

            s[side].ability = ability;
            s[side].abilitySuppressed = true;

            assert.equal(collect(s).events.length,0);
        });
    }
}

test("Two active abilities",() => {
    assert.equal(
        collect(state(
            {ability:"Shed Skin"},
            {ability:"Bad Dreams"}
        )).events.length,2
    );
});

test("No supported ability",() => {
    assert.equal(
        collect(state(
            {ability:"Torrent"},
            {ability:"Blaze"}
        )).events.length,0
    );
});

test("Fainted source omitted",() => {
    assert.equal(
        collect(state({
            currentHP:0,
            fainted:true,
            abilityKnown:false
        })).events.length,0
    );
});

for (const [name,extra] of [
    ["Unknown ability",{abilityKnown:false}],
    ["Unknown suppression",{abilitySuppressed:"unknown"}],
    ["Unknown active",{active:undefined}],
    ["Inactive source",{active:false}],
    ["Fainted conflict",{fainted:true}]
]) {
    test(name+" held",() => {
        expectHeld(collectAbilityResidualEvents(state(extra)));
    });
}

for (const key of [
    "coverageConfirmed",
    "speedEvidenceConfirmed",
    "handlerMetadataConfirmed"
]) {
    test(key+" required",() => {
        expectHeld(run(input(state(),{[key]:false})));
    });
}

test("Missing metadata",() => {
    expectHeld(run(input(state(),{abilityMetadata:{}})));
});

test("Unexpected metadata",() => {
    const i = input(state());
    i.abilityMetadata.unknown = {priority:0,effectOrder:0};
    expectHeld(run(i));
});

test("Duplicate ability registration",() => {
    const s = state();
    const i = input(s);

    i.baseEvents.push({
        event:collect(s).events[0],
        priority:0,
        effectOrder:0
    });

    expectHeld(run(i));
});

test("Empty schedule",() => {
    const r = evaluated(run(input(state(
        {ability:"Torrent"},
        {ability:"Blaze"}
    ))));

    assert.equal(r.outcomes.length,1);
    assert.equal(r.registeredAbilityEvents.length,0);
});

function statusEntries() {
    return createStatusResidualEvents(
        ["own","enemy"]
    ).map(event => ({
        event,
        priority:0,
        effectOrder:0
    }));
}

for (const status of ["brn","psn","tox"]) {
    test("Shed Skin and "+status,() => {
        const r = evaluated(run(
            input(state({status}),{
                baseEvents:statusEntries()
            }),
            resolveStatusResidualEvent
        ));

        assert.equal(r.outcomes.length,4);

        let curedProbability = 0;
        let retainedProbability = 0;
        let totalProbability = 0;
        let curedCount = 0;
        let retainedCount = 0;

        const orders = new Set();
        const orderProbability = new Map();
        const expectedHP = 154-(status === "tox" ? 9 : 19);

        for (const branch of r.outcomes) {
            const p = branch.state.own;
            const order = branch.events.map(e => e.id);
            const orderKey = order.join(">");

            orders.add(orderKey);

            assert.ok(Number.isFinite(branch.probability));
            assert.ok(branch.probability > 0);

            totalProbability += branch.probability;

            orderProbability.set(
                orderKey,
                (orderProbability.get(orderKey) || 0) +
                branch.probability
            );

            assert.equal(branch.state.enemy.currentHP,154);
            assert.equal(branch.state.enemy.status,"");
            assert.equal(p.fainted,false);

            const shedIndex = order.indexOf(
                "shed_skin_residual_own"
            );

            const statusIndex = order.indexOf(
                "status_residual_own"
            );

            assert.ok(shedIndex >= 0);
            assert.ok(statusIndex >= 0);
            assert.ok(shedIndex < statusIndex);

            if (p.status === "") {
                assert.equal(p.currentHP,154);
                assert.equal(p.toxicCounter,0);
                assert.equal(p.sleepState,null);

                curedProbability += branch.probability;
                curedCount++;
            }
            else {
                assert.equal(p.status,status);
                assert.equal(p.currentHP,expectedHP);
                assert.equal(
                    p.toxicCounter,
                    status === "tox" ? 1 : 0
                );

                retainedProbability += branch.probability;
                retainedCount++;
            }
        }

        assert.equal(orders.size,2);
        assert.equal(curedCount,2);
        assert.equal(retainedCount,2);

        for (const probability of orderProbability.values()) {
            assert.ok(Math.abs(probability-0.5)<1e-12);
        }

        assert.ok(Math.abs(totalProbability-1)<1e-12);
        assert.ok(Math.abs(curedProbability-0.33)<1e-12);
        assert.ok(Math.abs(retainedProbability-0.67)<1e-12);

        const expectedMeanHP =
            154*0.33 + expectedHP*0.67;

        assert.ok(
            Math.abs(r.expectedOwnHP-expectedMeanHP)<1e-9
        );
    });
}

for (const trickRoom of [false,true]) {
    for (const [ownSpeed,enemySpeed] of [
        [180,60],[60,180],[100,100]
    ]) {
        test("Dream/Shed order "+JSON.stringify([
            ownSpeed,enemySpeed,trickRoom
        ]),() => {
            const s = state(
                {ability:"Bad Dreams"},
                {
                    ability:"Shed Skin",
                    status:"slp",
                    sleepState:{remaining:3}
                }
            );

            const r = evaluated(run(input(s,{
                speeds:{own:ownSpeed,enemy:enemySpeed},
                trickRoom
            })));

            const dreamFirst = trickRoom
                ? ownSpeed < enemySpeed
                : ownSpeed > enemySpeed;

            const cured = r.outcomes.find(
                b => b.state.enemy.status === ""
            );

            const retained = r.outcomes.find(
                b => b.state.enemy.status === "slp"
            );

            assert.ok(cured && retained);

            assert.equal(
                cured.state.enemy.currentHP,
                dreamFirst ? 135 : 154
            );

            assert.equal(retained.state.enemy.currentHP,135);

            assert.ok(Math.abs(
                r.expectedEnemyHP -
                (dreamFirst ? 135 : 141.27)
            )<1e-9);
        });
    }
}

test("Speed Boost stored stage",() => {
    const r = evaluated(run(input(state({
        ability:"Speed Boost"
    }))));

    assert.equal(r.outcomes[0].state.own.boosts.spe,1);
});

test("Speed snapshot preserved",() => {
    const s = state(
        {ability:"Speed Boost"},
        {ability:"Shed Skin",status:"brn"}
    );

    const r = evaluated(run(input(s,{
        speeds:{own:90,enemy:100}
    })));

    for (const b of r.outcomes) {
        assert.deepEqual(b.events.map(e => e.id),[
            "shed_skin_residual_enemy",
            "speed_boost_residual_own"
        ]);
    }
});

test("Suppression before execution",() => {
    const r = evaluated(run(input(state({
        status:"brn"
    }),{
        baseEvents:[{
            event:{
                id:"synthetic_suppression",
                order:1,
                subOrder:0,
                mode:"individual",
                side:"own"
            },
            priority:0,
            effectOrder:0
        }]
    }),({state}) => {
        state.own.abilitySuppressed = true;

        return {
            status:"evaluated",
            outcomes:[{
                state,
                probability:1,
                reason:"test_only_suppression"
            }]
        };
    }));

    assert.equal(r.outcomes.length,1);
    assert.equal(r.outcomes[0].state.own.status,"brn");
});

function lethalState() {
    return state(
        {ability:"Bad Dreams"},
        {
            status:"slp",
            sleepState:{remaining:3},
            currentHP:1
        }
    );
}

test("Final faint",() => {
    const r = evaluated(run(input(lethalState())));
    assert.equal(r.winChance,1);
    assert.equal(r.outcomes[0].state.enemy.currentHP,0);
});

test("Faint with reserve",() => {
    const r = evaluated(run(input(lethalState(),{
        enemyBench:1
    })));

    assert.equal(r.ongoingChance,1);
    assert.equal(r.outcomes[0].replacementRequired.enemy,true);
});

test("Unknown remaining party",() => {
    expectHeld(run(input(lethalState(),{
        enemyBench:null
    })));
});

test("Branch budget",() => {
    expectHeld(run(input(state({status:"brn"}),{
        maxBranches:1
    })));
});

test("Deterministic 300 runs",() => {
    const i = input(state({status:"brn"}),{
        baseEvents:statusEntries()
    });

    const baseline = JSON.stringify(
        evaluated(run(i,resolveStatusResidualEvent))
    );

    for (let n=0;n<300;n++) {
        assert.equal(
            JSON.stringify(
                evaluated(run(i,resolveStatusResidualEvent))
            ),
            baseline
        );
    }
});

console.log("Unit tests: "+passed+"/"+(passed+failed));
console.log("Failed: "+failed);
process.exitCode = failed ? 1 : 0;
