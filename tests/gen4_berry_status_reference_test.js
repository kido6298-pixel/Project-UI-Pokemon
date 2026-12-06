"use strict";

const assert = require("node:assert/strict");
const {Battle, Teams} = require("pokemon-showdown");

const {
    calculateStatusBerryEffect
} = require("../src/gen4_berry_status_effect");

const berries = [
    "chestoberry",
    "cheriberry",
    "pechaberry",
    "rawstberry",
    "aspearberry",
    "persimberry",
    "lumberry"
];

const statuses = [
    "", "brn", "psn", "tox", "par", "slp", "frz"
];

const trials = 4;
const scenarios = [];

function addScenario(category, options) {
    scenarios.push({
        category,
        ability: "Torrent",
        embargo: false,
        confused: false,
        boundary: "update",
        ...options
    });
}

// Complete Update matrix.

for (const item of berries) {
    for (const status of statuses) {
        for (const confused of [false, true]) {
            addScenario("update_matrix", {
                item,
                status,
                confused
            });
        }
    }
}

// Suppression matrix.

for (const item of berries) {
    for (const status of statuses) {
        for (const confused of [false, true]) {
            for (const mode of ["klutz", "embargo"]) {
                addScenario("suppression_matrix", {
                    item,
                    status,
                    confused,
                    ability: mode === "klutz"
                        ? "Klutz"
                        : "Torrent",
                    embargo: mode === "embargo"
                });
            }
        }
    }
}

// Actual status application boundary.
// Lum can activate immediately.
// Other berries must wait for Update.

for (const item of berries) {
    for (const status of statuses.filter(Boolean)) {
        for (const confused of [false, true]) {
            addScenario("immediate_status", {
                item,
                status,
                confused,
                boundary: "after_set_status"
            });
        }
    }
}

// Suppression during actual status application.

for (const status of statuses.filter(Boolean)) {
    for (const confused of [false, true]) {
        for (const mode of ["klutz", "embargo"]) {
            addScenario("immediate_suppression", {
                item: "lumberry",
                status,
                confused,
                boundary: "after_set_status",
                ability: mode === "klutz"
                    ? "Klutz"
                    : "Torrent",
                embargo: mode === "embargo"
            });
        }
    }
}

// Status berries must not depend on HP thresholds.

const matchingStatuses = {
    chestoberry: "slp",
    cheriberry: "par",
    pechaberry: "tox",
    rawstberry: "brn",
    aspearberry: "frz",
    persimberry: "",
    lumberry: "tox"
};

for (const item of berries) {
    for (const hpMode of ["one", "half", "full"]) {
        addScenario("hp_independence", {
            item,
            status: matchingStatuses[item],
            confused: item === "persimberry" ||
                item === "lumberry",
            hpMode
        });
    }
}

assert.equal(scenarios.length, 423);

function setFor(name, ability = "Torrent") {
    return {
        name,
        species: "Blastoise",
        ability,
        item: "",
        nature: "Hardy",
        level: 50,
        moves: ["Splash"],
        evs: {
            hp: 0, atk: 0, def: 0,
            spa: 0, spd: 0, spe: 0
        },
        ivs: {
            hp: 31, atk: 31, def: 31,
            spa: 31, spd: 31, spe: 31
        }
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
        embargo: Boolean(target.volatiles.embargo),
        statusStateID: target.statusState?.id ?? "",
        toxicStage: target.statusState?.stage ?? null,
        sleepTime: target.statusState?.time ?? null,
        sleepStartTime:
            target.statusState?.startTime ?? null,
        confusionTime:
            target.volatiles.confusion?.time ?? null
    };
}

function assignItem(target, item) {
    target.item = item;
    target.itemState = {
        id: item,
        target
    };

    assert.equal(target.item, item);
}

function runScenario(options, index, trial) {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed: [
            index + 1,
            trial + 1,
            7919,
            31337
        ],
        send() {}
    });

    try {
        battle.setPlayer("p1", {
            name: "Own",
            team: Teams.pack([
                setFor("Target", options.ability)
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

        assert.ok(target && source);
        assert.equal(target.maxhp, 154);
        assert.equal(target.item, "");
        assert.equal(target.status, "");

        if (options.hpMode === "one") {
            target.hp = 1;
        } else if (options.hpMode === "half") {
            target.hp = Math.floor(target.maxhp / 2);
        } else if (options.hpMode === "full") {
            target.hp = target.maxhp;
        } else {
            target.hp = 100;
        }

        if (options.confused) {
            target.addVolatile("confusion", source);
            assert.ok(target.volatiles.confusion);
        }

        if (options.embargo) {
            target.addVolatile("embargo", source);
            assert.ok(target.volatiles.embargo);
        }

        if (
            options.boundary === "update" &&
            options.status !== ""
        ) {
            assert.equal(
                target.setStatus(options.status, source),
                true
            );

            assert.equal(target.status, options.status);

            if (options.status === "tox") {
                target.statusState.stage = 3;
            }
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
            gluttonyActive: false,
            status: options.boundary === "after_set_status"
                ? options.status
                : before.status,
            confused: before.confused,
            boundary: options.boundary,
            externalConsumptionBlocked: false
        };

        const immutable = structuredClone(input);

        const prediction =
            calculateStatusBerryEffect(input);

        assert.deepEqual(input, immutable);

        const logStart = battle.log.length;

        if (options.boundary === "after_set_status") {
            target.setStatus(options.status, source);
        } else {
            battle.runEvent("Update", target);
        }

        const after = snapshot(target);
        const events = battle.log.slice(logStart);

        const consumed =
            before.item !== "" && after.item === "";

        const statusCured =
            input.status !== "" &&
            after.status === "";

        const confusionCured =
            before.confused && !after.confused;

        const mismatches = [];

        if (options.boundary === "after_set_status") {
            const statusApplied = events.some(
                line => line.startsWith("|-status|p1a:") &&
                    line.split("|")[3] === options.status
            );

            if (!statusApplied) {
                mismatches.push("status_application_missing");
            }
        }

        if (prediction.status !== "evaluated") {
            mismatches.push("prediction_held");
        } else {
            const comparisons = {
                consumption: [
                    prediction.itemConsumptionRequired,
                    consumed
                ],
                major_status: [
                    prediction.afterStatus,
                    after.status
                ],
                confusion: [
                    prediction.afterConfused,
                    after.confused
                ],
                status_cure: [
                    prediction.statusCureRequested,
                    statusCured
                ],
                confusion_cure: [
                    prediction.confusionCureRequested,
                    confusionCured
                ]
            };

            for (const [name, values] of
                Object.entries(comparisons)) {
                if (values[0] !== values[1]) {
                    mismatches.push(name);
                }
            }

            if (prediction.toxicCounterResetRequired) {
                if (
                    after.status !== "" ||
                    (after.toxicStage ?? 0) !== 0
                ) {
                    mismatches.push("toxic_counter_reset");
                }
            }

            if (prediction.sleepStateResetRequired) {
                if (
                    after.status !== "" ||
                    after.sleepTime !== null ||
                    after.sleepStartTime !== null
                ) {
                    mismatches.push("sleep_state_reset");
                }
            }
        }

        if (
            options.boundary === "update" &&
            before.status === after.status
        ) {
            if (before.toxicStage !== after.toxicStage) {
                mismatches.push("unexpected_toxic_change");
            }

            if (
                before.sleepTime !== after.sleepTime ||
                before.sleepStartTime !== after.sleepStartTime
            ) {
                mismatches.push("unexpected_sleep_change");
            }
        }

        if (
            before.confused &&
            after.confused &&
            before.confusionTime !== after.confusionTime
        ) {
            mismatches.push("unexpected_confusion_time_change");
        }

        const consumptionLogged = events.some(
            line => line.startsWith("|-enditem|p1a:")
        );

        if (consumptionLogged !== consumed) {
            mismatches.push("consumption_log");
        }

        if (before.hp !== after.hp) {
            mismatches.push("unexpected_hp_change");
        }

        assert.equal(prediction.diagnosticOnly, true);
        assert.equal(prediction.effectApplied, false);
        assert.equal(prediction.itemConsumed, false);
        assert.equal(prediction.stateMutationApplied, false);
        assert.equal(prediction.executionAuthorized, false);
        assert.equal(
            prediction.productionSelectionAuthorized,
            false
        );

        return {
            options,
            input,
            before,
            after,
            prediction,
            consumed,
            statusCured,
            confusionCured,
            mismatches,
            events
        };
    } finally {
        battle.destroy();
    }
}

const totals = {
    comparisons: 0,
    matched: 0,
    mismatched: 0,
    held: 0,
    errors: 0,
    consumed: 0,
    notConsumed: 0,
    statusCured: 0,
    confusionCured: 0,
    bothCured: 0,
    toxicResets: 0,
    sleepResets: 0,
    immediateConsumed: 0
};

const categoryTotals = {};
const observedItems = new Set();
const failureGroups = new Set();

function recordFailure(type, index, trial, detail) {
    const key = index + ":" + type;

    if (failureGroups.has(key)) {
        return;
    }

    failureGroups.add(key);

    console.log(
        "REFERENCE_FAILURE " +
        JSON.stringify({
            type,
            index,
            trial,
            scenario: scenarios[index],
            detail
        })
    );
}

for (let index = 0; index < scenarios.length; index++) {
    const options = scenarios[index];

    const category = categoryTotals[options.category] ??= {
        comparisons: 0,
        matched: 0,
        mismatched: 0,
        held: 0,
        errors: 0
    };

    for (let trial = 0; trial < trials; trial++) {
        totals.comparisons++;
        category.comparisons++;

        try {
            const result = runScenario(
                options,
                index,
                trial
            );

            observedItems.add(options.item);

            if (result.consumed) {
                totals.consumed++;

                if (
                    options.boundary === "after_set_status"
                ) {
                    totals.immediateConsumed++;
                }
            } else {
                totals.notConsumed++;
            }

            if (result.statusCured) {
                totals.statusCured++;

                if (options.status === "tox") {
                    totals.toxicResets++;
                }

                if (options.status === "slp") {
                    totals.sleepResets++;
                }
            }

            if (result.confusionCured) {
                totals.confusionCured++;
            }

            if (
                result.statusCured &&
                result.confusionCured
            ) {
                totals.bothCured++;
            }

            if (result.prediction.status === "held") {
                totals.held++;
                category.held++;

                recordFailure(
                    "held",
                    index,
                    trial,
                    result
                );
            } else if (result.mismatches.length > 0) {
                totals.mismatched++;
                category.mismatched++;

                recordFailure(
                    result.mismatches.join(","),
                    index,
                    trial,
                    result
                );
            } else {
                totals.matched++;
                category.matched++;
            }
        } catch (error) {
            totals.errors++;
            category.errors++;

            recordFailure(
                "runtime_error",
                index,
                trial,
                {
                    message: error.message,
                    stack: error.stack
                }
            );
        }
    }
}

for (const [name, category] of
    Object.entries(categoryTotals)) {
    console.log(
        "CATEGORY_RESULT " +
        JSON.stringify({
            name,
            ...category
        })
    );
}

const accepted =
    scenarios.length === 423 &&
    totals.comparisons === 1692 &&
    totals.matched === totals.comparisons &&
    totals.mismatched === 0 &&
    totals.held === 0 &&
    totals.errors === 0 &&
    observedItems.size === 7 &&
    totals.consumed + totals.notConsumed ===
        totals.comparisons &&
    totals.consumed > 0 &&
    totals.notConsumed > 0 &&
    totals.statusCured > 0 &&
    totals.confusionCured > 0 &&
    totals.bothCured > 0 &&
    totals.toxicResets > 0 &&
    totals.sleepResets > 0 &&
    totals.immediateConsumed === 48 &&
    failureGroups.size === 0;

console.log("Scenarios: " + scenarios.length);
console.log("Trials per scenario: " + trials);
console.log("Status berries observed: " + observedItems.size);
console.log("Total comparisons: " + totals.comparisons);
console.log("Matched comparisons: " + totals.matched);
console.log("Mismatched comparisons: " + totals.mismatched);
console.log("Held comparisons: " + totals.held);
console.log("Runtime errors: " + totals.errors);
console.log("Consumed observations: " + totals.consumed);
console.log("Non-consumed observations: " + totals.notConsumed);
console.log("Major status cures: " + totals.statusCured);
console.log("Confusion cures: " + totals.confusionCured);
console.log("Combined cures: " + totals.bothCured);
console.log("Toxic resets: " + totals.toxicResets);
console.log("Sleep resets: " + totals.sleepResets);
console.log("Immediate consumptions: " + totals.immediateConsumed);
console.log("Unique failure groups: " + failureGroups.size);

console.log(
    "STATUS_EFFECT_REFERENCE: " +
    (accepted ? "PASS" : "HELD")
);

assert.equal(scenarios.length, 423);
assert.equal(trials, 4);
assert.equal(observedItems.size, 7);
assert.equal(totals.comparisons, 1692);
assert.equal(totals.matched, 1692);
assert.equal(totals.mismatched, 0);
assert.equal(totals.held, 0);
assert.equal(totals.errors, 0);
assert.equal(totals.consumed, 260);
assert.equal(totals.notConsumed, 1432);
assert.equal(totals.statusCured, 216);
assert.equal(totals.confusionCured, 104);
assert.equal(totals.bothCured, 60);
assert.equal(totals.toxicResets, 48);
assert.equal(totals.sleepResets, 36);
assert.equal(totals.immediateConsumed, 48);
assert.equal(failureGroups.size, 0);

assert.equal(
    Object.keys(categoryTotals).length,
    5
);

const expectedCategories = {
    update_matrix: 392,
    suppression_matrix: 784,
    immediate_status: 336,
    immediate_suppression: 96,
    hp_independence: 84
};

for (const [name, count] of
    Object.entries(expectedCategories)) {
    const category = categoryTotals[name];

    assert.ok(category, name);
    assert.equal(category.comparisons, count);
    assert.equal(category.matched, count);
    assert.equal(category.mismatched, 0);
    assert.equal(category.held, 0);
    assert.equal(category.errors, 0);
}

assert.equal(accepted, true);

console.log(
    "PERSISTENT_STATUS_EFFECT_REFERENCE: PASS"
);
