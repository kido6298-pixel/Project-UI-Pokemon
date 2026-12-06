"use strict";

const assert = require("node:assert/strict");

const {
    Battle,
    Teams,
    Dex
} = require("pokemon-showdown");

const {
    RECOVERY_BERRIES
} = require("../src/gen4_berry_eligibility");

const {
    calculateRecoveryBerryEffect
} = require("../src/gen4_berry_effect");

const dex = Dex.mod("gen4");

const trials = 4;
const scenarios = [];

function addScenario(category, options) {
    scenarios.push({
        category,
        ...options
    });
}

const natures = dex.natures.all().filter(
    nature => nature.exists
);

assert.equal(natures.length, 25);
assert.equal(RECOVERY_BERRIES.length, 7);

const flavorBerries = [
    "figyberry",
    "wikiberry",
    "magoberry",
    "aguavberry",
    "iapapaberry"
];

const dislikedNatures = {
    figyberry: "Modest",
    wikiberry: "Adamant",
    magoberry: "Brave",
    aguavberry: "Naughty",
    iapapaberry: "Lonely"
};

// All recovery berries, odd/even HP, activation boundaries.

for (const item of RECOVERY_BERRIES) {
    for (const hpIV of [29, 31]) {
        for (const hpMode of [
            "one",
            "below",
            "equal",
            "above",
            "full"
        ]) {
            addScenario("hp_boundary", {
                item,
                hpIV,
                hpMode,
                nature: "Hardy"
            });
        }
    }
}

// All nature/flavor combinations.

for (const item of flavorBerries) {
    for (const nature of natures) {
        for (const hpIV of [29, 31]) {
            addScenario("nature_flavor", {
                item,
                hpIV,
                hpMode: "equal",
                nature: nature.name
            });
        }
    }
}

// Item suppression and healing restrictions.

for (const item of RECOVERY_BERRIES) {
    for (const hpIV of [29, 31]) {
        for (const mode of [
            "klutz",
            "embargo",
            "healblock"
        ]) {
            addScenario("restriction", {
                item,
                hpIV,
                hpMode: "equal",
                nature: "Hardy",
                ability: mode === "klutz"
                    ? "Klutz"
                    : "Torrent",
                embargo: mode === "embargo",
                healblock: mode === "healblock"
            });
        }
    }
}

// Confusion application is distinct from a flavor request.

for (const item of flavorBerries) {
    for (const hpIV of [29, 31]) {
        for (const mode of [
            "normal",
            "owntempo",
            "already_confused"
        ]) {
            addScenario("confusion_interaction", {
                item,
                hpIV,
                hpMode: "equal",
                nature: dislikedNatures[item],
                ability: mode === "owntempo"
                    ? "Own Tempo"
                    : "Torrent",
                confused: mode === "already_confused"
            });
        }
    }
}

// Gluttony must not change recovery berry thresholds.

for (const item of RECOVERY_BERRIES) {
    for (const hpIV of [29, 31]) {
        for (const hpMode of ["equal", "above"]) {
            addScenario("gluttony", {
                item,
                hpIV,
                hpMode,
                nature: "Hardy",
                ability: "Gluttony"
            });
        }
    }
}

function setFor(name, options = {}) {
    return {
        name,
        species: "Blastoise",
        ability: options.ability || "Torrent",
        item: "",
        nature: options.nature || "Hardy",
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

    switch (mode) {
        case "one": return 1;
        case "below": return half - 1;
        case "equal": return half;
        case "above": return half + 1;
        case "full": return maxHP;
        default: throw new Error("Unknown HP mode");
    }
}

function snapshot(target) {
    return {
        currentHP: target.hp,
        maxHP: target.maxhp,
        baseMaxHP: target.baseMaxhp,
        item: target.item,
        ability: target.ability,
        status: target.status,
        confused: Boolean(target.volatiles.confusion),
        embargo: Boolean(target.volatiles.embargo),
        healblock: Boolean(target.volatiles.healblock),
        gluttonyActive:
            target.abilityState?.gluttony === true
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
            104729 % 65536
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

        assert.ok(target && source);
        assert.equal(target.item, "");

        const expectedHP =
            options.hpIV === 29 ? 153 : 154;

        assert.equal(target.maxhp, expectedHP);
        assert.equal(target.baseMaxhp, expectedHP);

        target.hp = getHP(
            target.maxhp,
            options.hpMode
        );

        if (options.embargo) {
            target.addVolatile("embargo", source);
            assert.ok(target.volatiles.embargo);
        }

        if (options.healblock) {
            target.addVolatile("healblock", source);
            assert.ok(target.volatiles.healblock);
        }

        if (options.confused) {
            target.addVolatile("confusion", source);
            assert.ok(target.volatiles.confusion);
        }

        assignItem(target, options.item);

        const before = snapshot(target);

        const input = {
            currentHP: before.currentHP,
            maxHP: before.maxHP,
            baseMaxHP: before.baseMaxHP,
            item: before.item,
            ability: before.ability,
            abilitySuppressed: false,
            itemSuppressed: false,
            embargo: before.embargo,
            gluttonyActive: before.gluttonyActive,
            status: before.status,
            confused: before.confused,
            boundary: "update",
            nature: options.nature,
            externalConsumptionBlocked: false
        };

        const immutable = structuredClone(input);

        const prediction =
            calculateRecoveryBerryEffect(input);

        assert.deepEqual(input, immutable);

        const logStart = battle.log.length;

        battle.runEvent("Update", target);

        const after = snapshot(target);

        const events = battle.log.slice(logStart);

        const consumed =
            before.item !== "" && after.item === "";

        const actualHealing =
            after.currentHP - before.currentHP;

        const confusionStarted =
            !before.confused && after.confused;

        const consumptionLogged = events.some(
            line => line.startsWith("|-enditem|p1a:")
        );

        const expectedConfusion =
            prediction.confusionRequested === true &&
            !before.confused &&
            before.ability !== "owntempo";

        const mismatches = [];

        if (prediction.status !== "evaluated") {
            mismatches.push("prediction_held");
        } else {
            if (
                prediction.itemConsumptionRequired !==
                consumed
            ) {
                mismatches.push("consumption");
            }

            if (prediction.afterHP !== after.currentHP) {
                mismatches.push("after_hp");
            }

            if (prediction.actualHealing !== actualHealing) {
                mismatches.push("healing_amount");
            }

            if (expectedConfusion !== confusionStarted) {
                mismatches.push("confusion_outcome");
            }
        }

        if (consumed !== consumptionLogged) {
            mismatches.push("consumption_log");
        }

        if (before.confused && !after.confused) {
            mismatches.push("unexpected_confusion_removal");
        }

        if (actualHealing < 0) {
            mismatches.push("unexpected_hp_loss");
        }

        if (after.currentHP > after.maxHP) {
            mismatches.push("hp_overflow");
        }

        assert.equal(prediction.diagnosticOnly, true);
        assert.equal(prediction.itemConsumed, false);
        assert.equal(prediction.confusionApplied, false);
        assert.equal(prediction.executionAuthorized, false);
        assert.equal(prediction.productionSelectionAuthorized, false);

        return {
            options,
            input,
            before,
            after,
            prediction,
            consumed,
            actualHealing,
            confusionStarted,
            expectedConfusion,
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
    oddHP: 0,
    evenHP: 0,
    confusionRequests: 0,
    confusionStarted: 0,
    confusionBlocked: 0
};

const categoryTotals = {};
const observedItems = new Set();
const observedNatures = new Set();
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
            observedNatures.add(options.nature);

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

            if (result.prediction.confusionRequested) {
                totals.confusionRequests++;

                if (!result.confusionStarted) {
                    totals.confusionBlocked++;
                }
            }

            if (result.confusionStarted) {
                totals.confusionStarted++;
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
    totals.comparisons === scenarios.length * trials &&
    totals.matched === totals.comparisons &&
    totals.mismatched === 0 &&
    totals.held === 0 &&
    totals.errors === 0 &&
    observedItems.size === 7 &&
    observedNatures.size === 25 &&
    totals.oddHP > 0 &&
    totals.evenHP > 0 &&
    totals.consumed > 0 &&
    totals.notConsumed > 0 &&
    totals.confusionStarted > 0 &&
    totals.confusionBlocked > 0;

console.log("\n=== RECOVERY EFFECT REFERENCE TOTALS ===");
console.log("Scenarios: " + scenarios.length);
console.log("Trials per scenario: " + trials);
console.log("Recovery berries observed: " + observedItems.size);
console.log("Natures observed: " + observedNatures.size);
console.log("Total comparisons: " + totals.comparisons);
console.log("Matched comparisons: " + totals.matched);
console.log("Mismatched comparisons: " + totals.mismatched);
console.log("Held comparisons: " + totals.held);
console.log("Runtime errors: " + totals.errors);
console.log("Consumed observations: " + totals.consumed);
console.log("Non-consumed observations: " + totals.notConsumed);
console.log("Odd HP comparisons: " + totals.oddHP);
console.log("Even HP comparisons: " + totals.evenHP);
console.log("Confusion requests: " + totals.confusionRequests);
console.log("Confusion started: " + totals.confusionStarted);
console.log("Confusion blocked or already present: " + totals.confusionBlocked);
console.log("Unique failure groups: " + failureGroups.size);

console.log(
    "RECOVERY_EFFECT_REFERENCE: " +
    (accepted ? "PASS" : "HELD")
);
// Persistent recovery reference acceptance gate.
// Preserve the verified scenario inventory and results.

assert.equal(scenarios.length, 420);
assert.equal(trials, 4);
assert.equal(observedItems.size, 7);
assert.equal(observedNatures.size, 25);

assert.equal(totals.comparisons, 1680);
assert.equal(totals.matched, 1680);
assert.equal(totals.mismatched, 0);
assert.equal(totals.held, 0);
assert.equal(totals.errors, 0);

assert.equal(totals.consumed, 1400);
assert.equal(totals.notConsumed, 280);
assert.equal(totals.oddHP, 840);
assert.equal(totals.evenHP, 840);

assert.equal(totals.confusionRequests, 280);
assert.equal(totals.confusionStarted, 200);
assert.equal(totals.confusionBlocked, 80);

assert.equal(failureGroups.size, 0);

assert.equal(
    totals.consumed + totals.notConsumed,
    totals.comparisons
);

assert.equal(
    totals.oddHP + totals.evenHP,
    totals.comparisons
);

assert.equal(
    totals.confusionStarted + totals.confusionBlocked,
    totals.confusionRequests
);

assert.equal(accepted, true);

console.log("PERSISTENT_RECOVERY_EFFECT_REFERENCE: PASS");
