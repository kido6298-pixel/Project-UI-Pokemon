"use strict";

const assert = require("node:assert/strict");
const {Battle, Teams, Dex} = require("pokemon-showdown");

const {
    evaluateBerryConsumption
} = require("../src/gen4_berry_consumption");

const dex = Dex.mod("gen4");

const flavors = {
    figyberry: "Modest",
    wikiberry: "Adamant",
    magoberry: "Brave",
    aguavberry: "Naughty",
    iapapaberry: "Lonely"
};

const totals = {
    battles: 0,
    comparisons: 0,
    matched: 0,
    mismatched: 0,
    errors: 0,
    unexpectedHeld: 0,
    legacyHoldsResolved: 0,
    newConfusionChecks: 0,
    existingConfusionChecks: 0,
    preventionChecks: 0,
    consumed: 0,
    notConsumed: 0,
    probabilityBranches: 0,
    repeatChecks: 0,
    compatibilityChecks: 0
};

const categories = {};
const failures = new Map();

function setFor(name, options = {}) {
    return {
        name,
        species: "Blastoise",
        level: 50,
        ability: options.ability ?? "Torrent",
        item: "",
        nature: options.nature ?? "Hardy",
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

function snapshot(target) {
    const confusion = target.volatiles.confusion;

    return {
        currentHP: target.hp,
        maxHP: target.maxhp,
        baseMaxHP: target.baseMaxhp,
        item: target.item,
        ability: target.ability,
        nature: target.set.nature,
        abilitySuppressed: target.ignoringAbility(),
        itemSuppressed: false,
        embargo: Boolean(target.volatiles.embargo),
        gluttonyActive:
            Boolean(target.abilityState.gluttony),
        status: target.status,
        toxicCounter:
            target.status === "tox"
                ? target.statusState.stage ?? 0
                : 0,
        sleepState:
            target.status === "slp"
                ? {
                    time: target.statusState.time,
                    startTime: target.statusState.startTime
                }
                : null,
        confused: Boolean(confusion),
        confusionState:
            confusion ? {time: confusion.time} : null,
        boosts: {
            atk: target.boosts.atk,
            def: target.boosts.def,
            spa: target.boosts.spa,
            spd: target.boosts.spd,
            spe: target.boosts.spe,
            accuracy: target.boosts.accuracy,
            evasion: target.boosts.evasion
        },
        focusEnergy:
            Boolean(target.volatiles.focusenergy)
    };
}

function request(state, mode = "resolve") {
    return {
        state,
        boundary: "update",
        externalConsumptionBlocked: false,
        externalBoostInteraction: false,
        confusionResolution: mode
    };
}

function evaluate(state, mode = "resolve") {
    const input = request(state, mode);
    const original = structuredClone(input);

    const result = evaluateBerryConsumption(input);

    assert.deepEqual(input, original);

    assert.equal(result.diagnosticOnly, true);
    assert.equal(result.executionAuthorized, false);
    assert.equal(result.formalEvidenceAuthorized, false);
    assert.equal(result.productionSelectionAuthorized, false);
    assert.equal(result.liveStateMutationApplied, false);
    assert.equal(result.naturalTriggerTimingCalculated, false);

    return result;
}

function compare(result, actual, consumed) {
    totals.comparisons++;

    if (result.status !== "evaluated") {
        totals.unexpectedHeld++;

        throw new Error(
            "Unexpected hold: " + result.reason
        );
    }

    assert.ok(
        Math.abs(result.probabilitySum - 1) < 1e-12
    );

    assert.ok(
        result.outcomes.every(branch =>
            Number.isFinite(branch.probability) &&
            branch.probability > 0 &&
            branch.probability <= 1
        )
    );

    totals.probabilityBranches +=
        result.outcomes.length;

    const matches = result.outcomes.filter(branch => {
        try {
            assert.deepEqual(branch.state, actual);
            assert.equal(branch.itemConsumed, consumed);
            return true;
        } catch {
            return false;
        }
    });

    if (matches.length !== 1) {
        totals.mismatched++;

        throw new Error(
            "Transition mismatch: " +
            JSON.stringify({
                actual,
                consumed,
                predicted: result.outcomes
            })
        );
    }

    totals.matched++;

    return matches[0];
}

function runScenario(options, index, trial) {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed: [
            1100 + index,
            2200 + trial,
            3300 + index * 3,
            4400 + trial * 7
        ],
        send() {}
    });

    totals.battles++;

    try {
        battle.setPlayer("p1", {
            name: "Own",
            team: Teams.pack([
                setFor("Own", options)
            ])
        });

        battle.setPlayer("p2", {
            name: "Enemy",
            team: Teams.pack([
                setFor("Enemy")
            ])
        });

        if (battle.requestState === "teampreview") {
            battle.makeChoices("team 1", "team 1");
        }

        battle.makeChoices("move 1", "move 1");

        const target = battle.p1.active[0];
        const enemy = battle.p2.active[0];

        if (options.suppressAbility) {
            assert.equal(
                target.addVolatile(
                    "gastroacid",
                    enemy,
                    dex.moves.get("gastroacid")
                ),
                true
            );

            assert.equal(
                target.ignoringAbility(),
                true
            );
        }

        if (options.safeguard) {
            assert.equal(
                target.side.addSideCondition(
                    "safeguard",
                    target,
                    dex.moves.get("safeguard")
                ),
                true
            );
        }

        if (options.substitute) {
            assert.equal(
                target.addVolatile(
                    "substitute",
                    target,
                    dex.moves.get("substitute")
                ),
                true
            );
        }

        if (options.existingTime !== undefined) {
            assert.equal(
                target.addVolatile(
                    "confusion",
                    target,
                    dex.moves.get("confuseray")
                ),
                true
            );

            target.volatiles.confusion.time =
                options.existingTime;
        }

        if (options.embargo) {
            assert.equal(
                target.addVolatile(
                    "embargo",
                    enemy,
                    dex.moves.get("embargo")
                ),
                true
            );
        }

        if (options.hpMode === "above") {
            target.hp =
                Math.floor(target.maxhp / 2) + 1;
        } else if (options.hpMode === "threshold") {
            target.hp =
                Math.floor(target.maxhp / 2);
        } else if (options.hpMode === "one") {
            target.hp = 1;
        } else {
            target.hp = 30;
        }

        target.item = options.item;

        target.itemState = {
            id: options.item,
            target
        };

        const before = snapshot(target);

        const legacy = evaluate(
            before,
            "not_required"
        );

        const prediction = evaluate(before);

        battle.runEvent("Update", target);

        const after = snapshot(target);
        const consumed = after.item === "";

        const matched = compare(
            prediction,
            after,
            consumed
        );

        assert.equal(
            consumed,
            options.expectConsumed
        );

        if (consumed) {
            totals.consumed++;
        } else {
            totals.notConsumed++;
        }

        if (options.expectNewConfusion) {
            assert.equal(after.confused, true);

            assert.deepEqual(
                prediction.outcomes.map(
                    branch =>
                        branch.state.confusionState.time
                ),
                [2,3,4,5]
            );

            assert.ok(
                prediction.outcomes.every(
                    branch =>
                        branch.probability === 0.25 &&
                        branch.itemConsumed === true &&
                        branch.confusionApplied === true
                )
            );

            assert.equal(
                matched.confusionApplied,
                true
            );

            totals.newConfusionChecks++;
        } else {
            assert.equal(
                prediction.outcomes.length,
                1
            );

            assert.equal(
                after.confused,
                options.existingTime !== undefined
            );
        }

        if (options.legacyHold) {
            assert.equal(legacy.status, "held");

            assert.equal(
                legacy.reason,
                "new_confusion_resolution_required"
            );

            totals.legacyHoldsResolved++;
        }

        if (options.existingTime !== undefined) {
            assert.deepEqual(
                after.confusionState,
                {time: options.existingTime}
            );

            totals.existingConfusionChecks++;
        }

        if (options.prevention) {
            assert.equal(after.confused, false);
            totals.preventionChecks++;
        }

        if (options.compatibility) {
            assert.deepEqual(prediction, legacy);
            totals.compatibilityChecks++;
        }

        battle.runEvent("Update", target);

        const repeatedActual = snapshot(target);
        const repeatedPrediction = evaluate(after);

        assert.equal(
            repeatedPrediction.status,
            "evaluated"
        );

        assert.equal(
            repeatedPrediction.outcomes.length,
            1
        );

        assert.equal(
            repeatedPrediction.outcomes[0].itemConsumed,
            false
        );

        assert.deepEqual(
            repeatedPrediction.outcomes[0].state,
            repeatedActual
        );

        assert.deepEqual(repeatedActual, after);

        totals.repeatChecks++;
    } finally {
        battle.destroy();
    }
}

const scenarios = [];

function add(category, name, options) {
    scenarios.push({
        category,
        name,
        ...options
    });
}

for (const [item, nature] of Object.entries(flavors)) {
    const common = {item, nature};

    add("legacy_hold", item, {
        ...common,
        expectConsumed: true,
        expectNewConfusion: true,
        legacyHold: true
    });

    for (const hpIV of [29,31]) {
        for (const hpMode of [
            "one",
            "threshold",
            "above"
        ]) {
            add(
                "hp_threshold",
                item + "_" + hpIV + "_" + hpMode,
                {
                    ...common,
                    hpIV,
                    hpMode,
                    expectConsumed: hpMode !== "above",
                    expectNewConfusion: hpMode !== "above",
                    compatibility: hpMode === "above"
                }
            );
        }
    }

    for (let existingTime = 1;
        existingTime <= 5;
        existingTime++) {

        add(
            "existing_confusion",
            item + "_" + existingTime,
            {
                ...common,
                existingTime,
                expectConsumed: true,
                compatibility: true
            }
        );
    }

    add("own_tempo", item, {
        ...common,
        ability: "Own Tempo",
        expectConsumed: true,
        prevention: true
    });

    add("suppressed_own_tempo", item, {
        ...common,
        ability: "Own Tempo",
        suppressAbility: true,
        expectConsumed: true,
        expectNewConfusion: true
    });

    add("safeguard", item, {
        ...common,
        safeguard: true,
        expectConsumed: true,
        expectNewConfusion: true
    });

    add("substitute", item, {
        ...common,
        substitute: true,
        expectConsumed: true,
        expectNewConfusion: true
    });

    add("neutral_nature", item, {
        item,
        nature: "Hardy",
        expectConsumed: true,
        compatibility: true
    });

    add("item_suppression", item + "_klutz", {
        ...common,
        ability: "Klutz",
        expectConsumed: false,
        compatibility: true
    });

    add("item_suppression", item + "_embargo", {
        ...common,
        embargo: true,
        expectConsumed: false,
        compatibility: true
    });
}

assert.equal(scenarios.length, 95);

for (const [index, scenario] of scenarios.entries()) {
    const category = categories[scenario.category] ??= {
        comparisons: 0,
        passed: 0,
        failed: 0
    };

    for (let trial = 0; trial < 8; trial++) {
        category.comparisons++;

        try {
            runScenario(scenario, index, trial);
            category.passed++;
        } catch (error) {
            totals.errors++;
            category.failed++;

            const key =
                scenario.category + "|" +
                scenario.name + "|" +
                error.message;

            if (!failures.has(key)) {
                failures.set(key, {
                    category: scenario.category,
                    scenario: scenario.name,
                    trial,
                    message: error.message
                });
            }
        }
    }
}

const accepted =
    totals.battles === 760 &&
    totals.comparisons === 760 &&
    totals.matched === 760 &&
    totals.mismatched === 0 &&
    totals.errors === 0 &&
    totals.unexpectedHeld === 0 &&
    totals.legacyHoldsResolved === 40 &&
    totals.newConfusionChecks === 320 &&
    totals.existingConfusionChecks === 200 &&
    totals.preventionChecks === 40 &&
    totals.consumed === 600 &&
    totals.notConsumed === 160 &&
    totals.probabilityBranches === 1720 &&
    totals.repeatChecks === 760 &&
    totals.compatibilityChecks === 400 &&
    Object.keys(categories).length === 9 &&
    failures.size === 0;

for (const [key, value] of Object.entries(totals)) {
    console.log(key + ": " + value);
}

console.log(
    "Category results: " +
    JSON.stringify(categories)
);

console.log(
    "Unique failure groups: " +
    failures.size
);

for (const failure of failures.values()) {
    console.log(
        "REFERENCE_FAILURE " +
        JSON.stringify(failure)
    );
}

console.log(
    "BERRY_CONFUSION_INTEGRATED_REFERENCE: " +
    (accepted ? "PASS" : "HELD")
);

if (!accepted) {
    process.exitCode = 1;
}

assert.equal(accepted, true);
assert.equal(totals.battles, 760);
assert.equal(totals.comparisons, 760);
assert.equal(totals.matched, 760);
assert.equal(totals.mismatched, 0);
assert.equal(totals.errors, 0);
assert.equal(totals.unexpectedHeld, 0);
assert.equal(totals.legacyHoldsResolved, 40);
assert.equal(totals.newConfusionChecks, 320);
assert.equal(totals.existingConfusionChecks, 200);
assert.equal(totals.preventionChecks, 40);
assert.equal(totals.consumed, 600);
assert.equal(totals.notConsumed, 160);
assert.equal(totals.probabilityBranches, 1720);
assert.equal(totals.repeatChecks, 760);
assert.equal(totals.compatibilityChecks, 400);
assert.equal(failures.size, 0);

const persistentExpectedCategories = {
    legacy_hold: 40,
    hp_threshold: 240,
    existing_confusion: 200,
    own_tempo: 40,
    suppressed_own_tempo: 40,
    safeguard: 40,
    substitute: 40,
    neutral_nature: 40,
    item_suppression: 80
};

assert.equal(Object.keys(categories).length, 9);

for (const [name, count] of
    Object.entries(persistentExpectedCategories)) {

    assert.deepEqual(categories[name], {
        comparisons: count,
        passed: count,
        failed: 0
    });
}
