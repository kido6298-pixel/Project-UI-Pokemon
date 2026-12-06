"use strict";

const assert = require("node:assert/strict");
const {Battle, Teams} = require("pokemon-showdown");

const {
    RECOVERY_BERRIES,
    STATUS_BERRIES,
    STAT_BERRIES,
    SUPPORTED_BERRIES,
    evaluateBerryEligibility
} = require("../src/gen4_berry_eligibility");

const scenarios = [];

function add(name, options = {}) {
    scenarios.push({
        name,
        item: "sitrusberry",
        ability: "Torrent",
        hpIV: 31,
        hpMode: "half",
        boundary: "update",
        status: "",
        confused: false,
        embargo: false,
        ...options
    });
}

const pinchBerries = [
    ...Object.keys(STAT_BERRIES),
    "lansatberry",
    "starfberry"
];

for (const item of RECOVERY_BERRIES) {
    for (const hpIV of [29, 31]) {
        for (const hpMode of [
            "above_half",
            "half",
            "below_half",
            "one"
        ]) {
            add(
                `${item}_${hpIV}_${hpMode}`,
                {item, hpIV, hpMode}
            );
        }
    }
}

for (const item of pinchBerries) {
    for (const hpIV of [29, 31]) {
        for (const hpMode of [
            "above_quarter",
            "quarter",
            "below_quarter",
            "one"
        ]) {
            add(
                `${item}_${hpIV}_${hpMode}`,
                {item, hpIV, hpMode}
            );
        }
    }

    for (const hpIV of [29, 31]) {
        for (const hpMode of [
            "above_half",
            "half",
            "below_half"
        ]) {
            add(
                `${item}_gluttony_${hpIV}_${hpMode}`,
                {
                    item,
                    hpIV,
                    hpMode,
                    ability: "Gluttony"
                }
            );
        }
    }
}

const statuses = [
    "", "brn", "psn", "tox", "par", "slp", "frz"
];

for (const item of Object.keys(STATUS_BERRIES)) {
    for (const status of statuses) {
        add(
            `${item}_status_${status || "none"}`,
            {item, status}
        );
    }

    add(`${item}_confusion`, {
        item,
        confused: true
    });

    add(`${item}_burn_confusion`, {
        item,
        status: "brn",
        confused: true
    });
}

for (const item of SUPPORTED_BERRIES) {
    for (const suppression of ["klutz", "embargo"]) {
        add(`${item}_${suppression}`, {
            item,
            hpMode: "one",
            status: "brn",
            confused: true,
            ability: suppression === "klutz"
                ? "Klutz"
                : "Torrent",
            embargo: suppression === "embargo"
        });
    }
}

for (const status of statuses.filter(Boolean)) {
    add(`lum_after_set_${status}`, {
        item: "lumberry",
        status,
        boundary: "after_set_status"
    });
}

for (const item of [
    "cheriberry",
    "pechaberry",
    "rawstberry",
    "chestoberry",
    "aspearberry"
]) {
    const status =
        item === "pechaberry"
            ? "psn"
            : STATUS_BERRIES[item];

    add(`${item}_after_set_status`, {
        item,
        status,
        boundary: "after_set_status"
    });
}

function setFor(name, options = {}) {
    return {
        name,
        species: "Blastoise",
        ability: options.ability || "Torrent",
        item: "",
        nature: "Hardy",
        level: 50,
        moves: ["Splash"],
        evs: {
            hp: 0, atk: 0, def: 0,
            spa: 0, spd: 0, spe: 0
        },
        ivs: {
            hp: options.hpIV ?? 31,
            atk: 31, def: 31,
            spa: 31, spd: 31, spe: 31
        }
    };
}

function getHP(maxHP, mode) {
    const half = Math.floor(maxHP / 2);
    const quarter = Math.floor(maxHP / 4);

    switch (mode) {
        case "above_half": return half + 1;
        case "half": return half;
        case "below_half": return half - 1;
        case "above_quarter": return quarter + 1;
        case "quarter": return quarter;
        case "below_quarter": return quarter - 1;
        case "one": return 1;
        default:
            throw new Error("Unknown HP mode: " + mode);
    }
}

function assignItem(target, item) {
    assert.equal(target.item, "");

    target.item = item;

    target.itemState = {
        id: item,
        target
    };
}

function snapshot(target) {
    return {
        hp: target.hp,
        maxHP: target.maxhp,
        item: target.item,
        ability: target.ability,
        status: target.status,
        confused: Boolean(target.volatiles.confusion),
        boosts: {...target.boosts},
        focusEnergy: Boolean(target.volatiles.focusenergy),
        gluttonyActive:
            target.abilityState?.gluttony === true,
        embargo: Boolean(target.volatiles.embargo)
    };
}

function runScenario(options, index, trial) {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed: [
            1300 + index,
            2400 + trial,
            3500 + index,
            4600 + trial
        ],
        send() {}
    });

    try {
        battle.setPlayer("p1", {
            name: "Own",
            team: Teams.pack([
                setFor("Target", options)
            ])
        });

        battle.setPlayer("p2", {
            name: "Enemy",
            team: Teams.pack([
                setFor("Source")
            ])
        });

        if (battle.requestState === "teampreview") {
            battle.makeChoices("team 1", "team 1");
        }

        battle.makeChoices("move 1", "move 1");

        const target = battle.p1.active[0];
        const source = battle.p2.active[0];

        // Confirm genuinely odd/even maximum HP.
        assert.equal(
            target.maxhp,
            options.hpIV === 29 ? 153 : 154
        );

        target.hp = getHP(
            target.maxhp,
            options.hpMode
        );

        if (options.embargo) {
            assert.ok(
                target.addVolatile(
                    "embargo",
                    source,
                    battle.dex.moves.get("embargo")
                )
            );
        }

        if (options.confused) {
            assert.ok(
                target.addVolatile(
                    "confusion",
                    source,
                    battle.dex.moves.get("confuseray")
                )
            );
        }

        if (
            options.boundary === "update" &&
            options.status
        ) {
            assert.ok(
                target.setStatus(options.status, source)
            );
        }

        assignItem(target, options.item);

        const before = snapshot(target);

        const input = {
            currentHP: before.hp,
            maxHP: before.maxHP,
            item: before.item,
            ability: before.ability,
            abilitySuppressed: false,
            itemSuppressed: false,
            embargo: before.embargo,
            gluttonyActive: before.gluttonyActive,
            status:
                options.boundary === "after_set_status"
                    ? options.status
                    : before.status,
            confused: before.confused,
            boundary: options.boundary
        };

        const originalInput = structuredClone(input);

        const prediction =
            evaluateBerryEligibility(input);

        assert.deepEqual(input, originalInput);

        assert.equal(prediction.effectApplied, false);
        assert.equal(prediction.itemConsumed, false);
        assert.equal(prediction.executionAuthorized, false);

        const logStart = battle.log.length;

        if (options.boundary === "update") {
            battle.runEvent("Update", target);
        } else {
            target.setStatus(options.status, source);
        }

        const after = snapshot(target);

        const events = battle.log.slice(logStart);

        const consumed =
            before.item !== "" &&
            after.item === "";

        if (consumed) {
            assert.ok(
                events.some(line =>
                    line.startsWith("|-enditem|p1a:")
                ),
                "Missing consumption evidence"
            );
        }

        if (options.boundary === "after_set_status") {
            assert.ok(
                events.some(line =>
                    line.startsWith("|-status|p1a:")
                ),
                "Missing status application evidence"
            );
        }

        return {
            input,
            prediction,
            before,
            after,
            consumed,
            events,
            matched:
                prediction.status === "evaluated" &&
                prediction.eligible === consumed
        };
    } finally {
        battle.destroy();
    }
}

const trials = 4;

const totals = {
    comparisons: 0,
    matched: 0,
    mismatched: 0,
    held: 0,
    errors: 0,
    consumed: 0,
    notConsumed: 0,
    oddHP: 0,
    evenHP: 0
};

const categoryTotals = {};
const failures = [];
const observedItems = new Set();

for (const [index, options] of scenarios.entries()) {
    const group = {
        scenario: options.name,
        comparisons: 0,
        matched: 0,
        mismatched: 0,
        held: 0,
        errors: 0
    };

    for (let trial = 0; trial < trials; trial++) {
        totals.comparisons++;
        group.comparisons++;

        try {
            const result = runScenario(
                options, index, trial
            );

            observedItems.add(options.item);

            if (result.before.maxHP % 2 === 0) {
                totals.evenHP++;
            } else {
                totals.oddHP++;
            }

            if (result.consumed) {
                totals.consumed++;
            } else {
                totals.notConsumed++;
            }

            const category =
                result.prediction.category ||
                result.prediction.reason;

            categoryTotals[category] ??= {
                matched: 0,
                mismatched: 0,
                held: 0
            };

            if (result.prediction.status === "held") {
                totals.held++;
                group.held++;
                categoryTotals[category].held++;

                failures.push({
                    scenario: options.name,
                    trial,
                    type: "held",
                    result
                });
            } else if (result.matched) {
                totals.matched++;
                group.matched++;
                categoryTotals[category].matched++;
            } else {
                totals.mismatched++;
                group.mismatched++;
                categoryTotals[category].mismatched++;

                failures.push({
                    scenario: options.name,
                    trial,
                    type: "mismatch",
                    result
                });
            }
        } catch (error) {
            totals.errors++;
            group.errors++;

            failures.push({
                scenario: options.name,
                trial,
                type: "runtime_error",
                message: error.message,
                stack: error.stack
            });
        }
    }

    console.log(
        "GROUP_RESULT " + JSON.stringify(group)
    );
}

console.log("\n=== CATEGORY RESULTS ===");

for (const [category, counts] of
    Object.entries(categoryTotals)) {
    console.log(
        JSON.stringify({category, ...counts})
    );
}

console.log("\n=== FAILURE DETAILS ===");

const reported = new Set();

for (const failure of failures) {
    const key = failure.scenario + ":" + failure.type;

    if (reported.has(key)) continue;

    reported.add(key);

    console.log(
        "REFERENCE_FAILURE " +
        JSON.stringify(failure)
    );
}

assert.equal(
    totals.comparisons,
    scenarios.length * trials
);

assert.equal(
    totals.matched +
    totals.mismatched +
    totals.held +
    totals.errors,
    totals.comparisons
);

console.log("\n=== REFERENCE COMPARISON TOTALS ===");
console.log("Scenarios: " + scenarios.length);
console.log("Trials per scenario: " + trials);
console.log("Supported berries observed: " + observedItems.size);
console.log("Total comparisons: " + totals.comparisons);
console.log("Matched comparisons: " + totals.matched);
console.log("Mismatched comparisons: " + totals.mismatched);
console.log("Held comparisons: " + totals.held);
console.log("Runtime errors: " + totals.errors);
console.log("Consumed observations: " + totals.consumed);
console.log("Non-consumed observations: " + totals.notConsumed);
console.log("Odd HP comparisons: " + totals.oddHP);
console.log("Even HP comparisons: " + totals.evenHP);

const accepted =
    totals.matched === totals.comparisons &&
    observedItems.size === 21 &&
    totals.oddHP > 0 &&
    totals.evenHP > 0 &&
    totals.consumed > 0 &&
    totals.notConsumed > 0;

console.log(
    "BERRY_ELIGIBILITY_REFERENCE: " +
    (accepted ? "PASS" : "HELD")
);
// Persistent reference acceptance gate.
// Any incomplete coverage or failed comparison must fail CI.

assert.equal(
    totals.matched,
    totals.comparisons,
    "Every reference comparison must match"
);

assert.equal(totals.mismatched, 0);
assert.equal(totals.held, 0);
assert.equal(totals.errors, 0);

assert.equal(observedItems.size, 21);
assert.ok(totals.oddHP > 0);
assert.ok(totals.evenHP > 0);
assert.ok(totals.consumed > 0);
assert.ok(totals.notConsumed > 0);

assert.equal(
    totals.oddHP + totals.evenHP,
    totals.comparisons
);

assert.equal(
    totals.consumed + totals.notConsumed,
    totals.comparisons
);

assert.equal(
    accepted,
    true,
    "Berry eligibility reference acceptance failed"
);

console.log("PERSISTENT_BERRY_ELIGIBILITY_REFERENCE: PASS");
