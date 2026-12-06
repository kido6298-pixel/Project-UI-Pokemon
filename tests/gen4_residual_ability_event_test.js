"use strict";

const assert = require("node:assert/strict");

const {
    createAbilityResidualEvents,
    resolveAbilityResidualEvent
} = require("../src/gen4_residual_ability_event");

const {
    evaluateHandlerOrderedResidualSchedule
} = require("../src/gen4_residual_scheduler");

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

function pokemon(ability, extra = {}) {
    return {
        species: "Blastoise",
        ability,
        currentHP: 154,
        maxHP: 154,
        baseMaxHP: 154,
        status: "",
        toxicCounter: 0,
        sleepState: null,
        active: true,
        activeTurns: 1,
        fainted: false,
        boosts: {
            atk: 0,
            def: 0,
            spa: 0,
            spd: 0,
            spe: 0
        },
        ...extra
    };
}

function state(own = {}, enemy = {}) {
    return {
        own: pokemon("Shed Skin", own),
        enemy: pokemon("Torrent", enemy),
        field: {}
    };
}

function event(prefix, side = "own") {
    const result = createAbilityResidualEvents().find(
        value => value.id ===
            prefix + "_residual_" + side
    );

    assert.ok(result);
    return result;
}

function run(prefix, input, side = "own") {
    const before = JSON.stringify(input);

    const result = resolveAbilityResidualEvent({
        event: event(prefix, side),
        state: input
    });

    assert.equal(JSON.stringify(input), before);

    if (result.status === "evaluated") {
        const sum = result.outcomes.reduce(
            (total, branch) =>
                total + branch.probability,
            0
        );

        assert.ok(Math.abs(sum - 1) < 1e-12);
    }

    return result;
}

function single(result) {
    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 1);
    assert.equal(result.outcomes[0].probability, 1);

    return result.outcomes[0].state;
}

function expectHeld(result) {
    assert.equal(result.status, "held");
    assert.equal(typeof result.reason, "string");
}

test("Six unique event definitions", () => {
    const events = createAbilityResidualEvents();

    assert.equal(events.length, 6);
    assert.equal(
        new Set(events.map(e => e.id)).size,
        6
    );

    for (const e of events) {
        assert.equal(e.order, 10);
        assert.equal(e.mode, "individual");

        assert.equal(
            e.subOrder,
            e.id.startsWith("bad_dreams") ? 10 : 3
        );
    }
});

test("Event definitions are independent", () => {
    const first = createAbilityResidualEvents();

    first[0].order = 999;

    assert.equal(
        createAbilityResidualEvents()[0].order,
        10
    );
});

test("Unsupported event held", () => {
    expectHeld(resolveAbilityResidualEvent({
        event: {
            ...event("shed_skin"),
            subOrder: 99
        },
        state: state()
    }));
});

test("Invalid HP held", () => {
    expectHeld(run(
        "shed_skin",
        state({currentHP: 155})
    ));
});

test("Faint state conflict held", () => {
    expectHeld(run(
        "shed_skin",
        state({fainted: true})
    ));
});

for (const status of [
    "brn", "psn", "tox",
    "par", "slp", "frz"
]) {
    test("Shed Skin branches: " + status, () => {
        const input = state({
            status,
            toxicCounter: status === "tox" ? 4 : 0,
            sleepState: status === "slp"
                ? {remaining: 3}
                : null,
            confused: true,
            item: "Leftovers",
            config: {
                ability: "Shed Skin",
                status,
                curHP: 154
            }
        });

        const result = run("shed_skin", input);

        assert.equal(result.status, "evaluated");
        assert.equal(result.outcomes.length, 2);

        const [cured, retained] = result.outcomes;

        assert.equal(cured.probability, 0.33);
        assert.equal(retained.probability, 0.67);

        assert.equal(cured.state.own.status, "");
        assert.equal(cured.state.own.toxicCounter, 0);
        assert.equal(cured.state.own.sleepState, null);
        assert.equal(cured.state.own.config.status, "");

        assert.equal(cured.state.own.currentHP, 154);
        assert.equal(cured.state.own.confused, true);
        assert.equal(cured.state.own.item, "Leftovers");

        assert.deepEqual(retained.state, input);

        cured.state.own.currentHP = 1;

        assert.equal(
            retained.state.own.currentHP,
            154
        );

        assert.equal(input.own.currentHP, 154);
    });
}

test("Shed Skin healthy", () => {
    const input = state();

    assert.deepEqual(
        single(run("shed_skin", input)),
        input
    );
});

test("Shed Skin enemy side", () => {
    const input = state({}, {
        ability: "Shed Skin",
        status: "brn"
    });

    const result = run(
        "shed_skin", input, "enemy"
    );

    assert.equal(
        result.outcomes[0].state.enemy.status,
        ""
    );

    assert.deepEqual(
        result.outcomes[0].state.own,
        input.own
    );
});

test("Shed Skin suppressed", () => {
    const input = state({
        status: "brn",
        abilitySuppressed: true
    });

    assert.deepEqual(
        single(run("shed_skin", input)),
        input
    );
});

test("Shed Skin fainted", () => {
    const input = state({
        currentHP: 0,
        fainted: true,
        status: "brn"
    });

    assert.deepEqual(
        single(run("shed_skin", input)),
        input
    );
});

test("Shed Skin unknown ability", () => {
    expectHeld(run(
        "shed_skin",
        state({abilityKnown: false})
    ));
});

test("Shed Skin unknown status", () => {
    expectHeld(run(
        "shed_skin",
        state({status: undefined})
    ));
});

test("Shed Skin status conflict", () => {
    expectHeld(run(
        "shed_skin",
        state({
            status: "brn",
            config: {status: "psn"}
        })
    ));
});

test("Shed Skin confusion alone unchanged", () => {
    const input = state({confused: true});

    assert.deepEqual(
        single(run("shed_skin", input)),
        input
    );
});

for (let stage = -6; stage <= 6; stage++) {
    test("Speed Boost stage " + stage, () => {
        const input = state({
            ability: "Speed Boost",
            boosts: {
                atk: 2,
                spe: stage
            }
        });

        const output = single(
            run("speed_boost", input)
        );

        assert.equal(
            output.own.boosts.spe,
            Math.min(6, stage + 1)
        );

        assert.equal(output.own.boosts.atk, 2);
        assert.equal(output.own.currentHP, 154);
    });
}

test("Speed Boost entry turn", () => {
    const input = state({
        ability: "Speed Boost",
        activeTurns: 0
    });

    assert.deepEqual(
        single(run("speed_boost", input)),
        input
    );
});

test("Speed Boost activeTurns unknown", () => {
    expectHeld(run(
        "speed_boost",
        state({
            ability: "Speed Boost",
            activeTurns: undefined
        })
    ));
});

test("Speed Boost stage unknown", () => {
    expectHeld(run(
        "speed_boost",
        state({
            ability: "Speed Boost",
            boosts: {}
        })
    ));
});

test("Speed Boost config synchronization", () => {
    const output = single(run(
        "speed_boost",
        state({
            ability: "Speed Boost",
            boosts: {spe: 2},
            config: {boosts: {spe: 2, atk: 1}}
        })
    ));

    assert.equal(output.own.boosts.spe, 3);
    assert.equal(output.own.config.boosts.spe, 3);
    assert.equal(output.own.config.boosts.atk, 1);
});

test("Speed Boost config conflict", () => {
    expectHeld(run(
        "speed_boost",
        state({
            ability: "Speed Boost",
            boosts: {spe: 2},
            config: {boosts: {spe: 3}}
        })
    ));
});

test("Speed Boost suppressed", () => {
    const input = state({
        ability: "Speed Boost",
        abilitySuppressed: true
    });

    assert.deepEqual(
        single(run("speed_boost", input)),
        input
    );
});

test("Speed Boost inactive source", () => {
    const input = state({
        ability: "Speed Boost",
        active: false
    });

    assert.deepEqual(
        single(run("speed_boost", input)),
        input
    );
});

function dreamState(target = {}, source = {}) {
    return state(
        {ability: "Bad Dreams", ...source},
        {status: "slp", ...target}
    );
}

test("Bad Dreams normal damage", () => {
    const output = single(run(
        "bad_dreams", dreamState()
    ));

    assert.equal(output.enemy.currentHP, 135);
    assert.equal(output.enemy.status, "slp");
    assert.equal(output.own.currentHP, 154);
});

for (const status of [
    "", "brn", "psn", "tox", "par", "frz"
]) {
    test("Bad Dreams no damage: " + status, () => {
        const input = dreamState({status});

        assert.deepEqual(
            single(run("bad_dreams", input)),
            input
        );
    });
}

test("Bad Dreams baseMaxHP differs from maxHP", () => {
    const output = single(run(
        "bad_dreams",
        dreamState({
            baseMaxHP: 136
        })
    ));

    assert.equal(output.enemy.currentHP, 137);
});

test("Bad Dreams odd baseMaxHP", () => {
    const output = single(run(
        "bad_dreams",
        dreamState({baseMaxHP: 153})
    ));

    assert.equal(output.enemy.currentHP, 135);
});

test("Bad Dreams lethal damage", () => {
    const output = single(run(
        "bad_dreams",
        dreamState({
            currentHP: 1,
            config: {curHP: 1}
        })
    ));

    assert.equal(output.enemy.currentHP, 0);
    assert.equal(output.enemy.fainted, true);
    assert.equal(output.enemy.config.curHP, 0);
});

test("Bad Dreams target already fainted", () => {
    const input = dreamState({
        currentHP: 0,
        fainted: true,
        status: "fnt"
    });

    assert.deepEqual(
        single(run("bad_dreams", input)),
        input
    );
});

test("Bad Dreams source fainted", () => {
    const input = dreamState({}, {
        currentHP: 0,
        fainted: true
    });

    assert.deepEqual(
        single(run("bad_dreams", input)),
        input
    );
});

test("Bad Dreams Magic Guard", () => {
    const input = dreamState({
        ability: "Magic Guard"
    });

    assert.deepEqual(
        single(run("bad_dreams", input)),
        input
    );
});

test("Bad Dreams suppressed Magic Guard", () => {
    const output = single(run(
        "bad_dreams",
        dreamState({
            ability: "Magic Guard",
            abilitySuppressed: true
        })
    ));

    assert.equal(output.enemy.currentHP, 135);
});

test("Bad Dreams suppressed source", () => {
    const input = dreamState({}, {
        abilitySuppressed: true
    });

    assert.deepEqual(
        single(run("bad_dreams", input)),
        input
    );
});

test("Bad Dreams unknown target ability", () => {
    expectHeld(run(
        "bad_dreams",
        dreamState({abilityKnown: false})
    ));
});

test("Bad Dreams unknown target status", () => {
    expectHeld(run(
        "bad_dreams",
        dreamState({status: undefined})
    ));
});

test("Bad Dreams missing baseMaxHP", () => {
    expectHeld(run(
        "bad_dreams",
        dreamState({baseMaxHP: undefined})
    ));
});

test("Bad Dreams enemy side", () => {
    const input = state({
        status: "slp",
        ability: "Torrent"
    }, {
        ability: "Bad Dreams"
    });

    const output = single(
        run("bad_dreams", input, "enemy")
    );

    assert.equal(output.own.currentHP, 135);
    assert.equal(output.enemy.currentHP, 154);
});

function orderedInput(
    ownSpeed, enemySpeed, trickRoom
) {
    return {
        ...dreamState({ability: "Shed Skin"}),
        ownBench: 0,
        enemyBench: 0,
        orderEvidence: {
            events: [
                {
                    event: event("bad_dreams"),
                    priority: 0,
                    effectOrder: 0
                },
                {
                    event: event("shed_skin", "enemy"),
                    priority: 0,
                    effectOrder: 0
                }
            ],
            speeds: {
                own: ownSpeed,
                enemy: enemySpeed
            },
            trickRoom,
            speedEvidenceConfirmed: true,
            handlerMetadataConfirmed: true
        },
        maxBranches: 100
    };
}

for (const trickRoom of [false, true]) {
    for (const [ownSpeed, enemySpeed] of [
        [180, 60],
        [60, 180],
        [100, 100]
    ]) {
        test(
            "Ordered integration " +
            JSON.stringify([
                ownSpeed, enemySpeed, trickRoom
            ]),
            () => {
                const input = orderedInput(
                    ownSpeed,
                    enemySpeed,
                    trickRoom
                );

                const before = JSON.stringify(input);

                const result =
                    evaluateHandlerOrderedResidualSchedule(
                        input,
                        resolveAbilityResidualEvent
                    );

                assert.equal(
                    JSON.stringify(input),
                    before
                );

                assert.equal(
                    result.status,
                    "evaluated",
                    result.reason
                );

                assert.equal(result.outcomes.length, 2);

                const dreamFirst = trickRoom
                    ? ownSpeed < enemySpeed
                    : ownSpeed > enemySpeed;

                const cured = result.outcomes.find(
                    branch =>
                        branch.state.enemy.status === ""
                );

                const retained = result.outcomes.find(
                    branch =>
                        branch.state.enemy.status === "slp"
                );

                assert.ok(cured && retained);

                assert.ok(
                    Math.abs(cured.probability - 0.33)
                        < 1e-12
                );

                assert.ok(
                    Math.abs(retained.probability - 0.67)
                        < 1e-12
                );

                assert.equal(
                    cured.state.enemy.currentHP,
                    dreamFirst ? 135 : 154
                );

                assert.equal(
                    retained.state.enemy.currentHP,
                    135
                );

                const expectedHP = dreamFirst
                    ? 135
                    : 154 - 19 * 0.67;

                assert.ok(
                    Math.abs(
                        result.expectedEnemyHP -
                        expectedHP
                    ) < 1e-9
                );

                assert.equal(
                    result.diagnosticOnly, true
                );

                assert.equal(
                    result.executionAuthorized, false
                );

                assert.equal(
                    result.productionSelectionAuthorized,
                    false
                );
            }
        );
    }
}

test("Bad Dreams final faint stops later event", () => {
    const input = orderedInput(180, 60, false);

    input.enemy.currentHP = 1;

    const result =
        evaluateHandlerOrderedResidualSchedule(
            input,
            resolveAbilityResidualEvent
        );

    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 1);
    assert.equal(result.winChance, 1);
    assert.equal(
        result.outcomes[0].events.length,
        1
    );
});

test("Bad Dreams faint with reserve", () => {
    const input = orderedInput(180, 60, false);

    input.enemy.currentHP = 1;
    input.enemyBench = 1;

    const result =
        evaluateHandlerOrderedResidualSchedule(
            input,
            resolveAbilityResidualEvent
        );

    assert.equal(result.status, "evaluated");
    assert.equal(result.ongoingChance, 1);
    assert.equal(
        result.outcomes[0].replacementRequired.enemy,
        true
    );
});

test("Bad Dreams HP boundaries 1 through 714", () => {
    for (let hp = 1; hp <= 714; hp++) {
        const input = dreamState({
            currentHP: hp,
            maxHP: hp,
            baseMaxHP: hp
        });

        const output = single(
            run("bad_dreams", input)
        );

        assert.equal(
            output.enemy.currentHP,
            Math.max(
                0,
                hp - Math.max(1, Math.floor(hp / 8))
            )
        );
    }
});

test("Deterministic 300 repeated evaluations", () => {
    const input = state({
        status: "tox",
        toxicCounter: 5
    });

    const expected = JSON.stringify(
        run("shed_skin", input)
    );

    for (let i = 0; i < 300; i++) {
        assert.equal(
            JSON.stringify(
                run("shed_skin", input)
            ),
            expected
        );
    }
});

console.log("\n=== ABILITY EVENT TEST SUMMARY ===");
console.log("Passed:", passed);
console.log("Failed:", failed);
console.log("Total:", passed + failed);
console.log("HP boundary cases: 714");
console.log("Deterministic evaluations: 300");
console.log("Independent cartridge validation: NOT COMPLETED");

if (failed) {
    console.log("ABILITY_EVENT_TEST: HELD");
    process.exitCode = 1;
}
else {
    console.log("ABILITY_EVENT_TEST: PASS");
}
