"use strict";

const assert = require("node:assert/strict");
const {Battle, Teams} = require("pokemon-showdown");

const {
    SUPPORTED,
    evaluateBerryConsumption
} = require("../src/gen4_berry_consumption");

const stats = [
    "atk", "def", "spa", "spd", "spe",
    "accuracy", "evasion"
];

const recoveryBerries = [
    "oranberry", "sitrusberry", "figyberry",
    "wikiberry", "magoberry", "aguavberry",
    "iapapaberry"
];

const flavorNatures = {
    figyberry: "Modest",
    wikiberry: "Adamant",
    magoberry: "Brave",
    aguavberry: "Naughty",
    iapapaberry: "Lonely"
};

const statusBerries = {
    chestoberry: "slp",
    cheriberry: "par",
    pechaberry: "tox",
    rawstberry: "brn",
    aspearberry: "frz",
    persimberry: "",
    lumberry: "tox"
};

const statBerries = {
    liechiberry: "atk",
    ganlonberry: "def",
    salacberry: "spe",
    petayaberry: "spa",
    apicotberry: "spd",
    lansatberry: null,
    starfberry: null
};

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

function snapshot(pokemon) {
    return {
        currentHP: pokemon.hp,
        maxHP: pokemon.maxhp,
        baseMaxHP: pokemon.baseMaxhp,
        item: pokemon.item,
        ability: pokemon.ability,
        nature: pokemon.set.nature,
        abilitySuppressed:
            pokemon.ignoringAbility(),
        itemSuppressed: false,
        embargo:
            Boolean(pokemon.volatiles.embargo),
        gluttonyActive:
            Boolean(pokemon.abilityState.gluttony),
        status: pokemon.status,
        toxicCounter:
            pokemon.status === "tox"
                ? pokemon.statusState.stage ?? 0
                : 0,
        sleepState:
            pokemon.status === "slp"
                ? {
                    time: pokemon.statusState.time,
                    startTime:
                        pokemon.statusState.startTime
                }
                : null,
        confused:
            Boolean(pokemon.volatiles.confusion),
        confusionState:
            pokemon.volatiles.confusion
                ? {
                    time:
                        pokemon.volatiles.confusion.time
                }
                : null,
        boosts: Object.fromEntries(
            stats.map(stat => [
                stat,
                pokemon.boosts[stat]
            ])
        ),
        focusEnergy:
            Boolean(pokemon.volatiles.focusenergy)
    };
}

const scenarios = [];

function add(category, item, options = {}) {
    scenarios.push({
        category,
        item,
        ...options
    });
}

for (const item of recoveryBerries) {
    for (const hpIV of [29, 31]) {
        for (const hpMode of [
            "one",
            "half",
            "above_half",
            "full"
        ]) {
            add("recovery_threshold", item, {
                hpIV,
                hpMode
            });
        }
    }
}

for (const [item, nature] of
    Object.entries(flavorNatures)) {
    add("flavor_existing_confusion", item, {
        nature,
        confused: true
    });

    add("flavor_new_confusion", item, {
        nature,
        expectHeld: true
    });

    add("flavor_own_tempo", item, {
        nature,
        ability: "Own Tempo",
        confusionResolution: "blocked"
    });
}

for (const item of Object.keys(statusBerries)) {
    for (const status of [
        "", "brn", "psn", "tox",
        "par", "slp", "frz"
    ]) {
        for (const confused of [false, true]) {
            add("status_matrix", item, {
                status,
                confused
            });
        }
    }
}

for (const [item, stat] of
    Object.entries(statBerries)) {
    for (const hpIV of [29, 31]) {
        for (const hpMode of [
            "one",
            "quarter",
            "above_quarter",
            "half"
        ]) {
            add("pinch_threshold", item, {
                hpIV,
                hpMode
            });
        }
    }

    for (const ability of [
        "Torrent",
        "Gluttony",
        "Simple"
    ]) {
        for (const stage of [-6, 0, 5, 6]) {
            add("stored_boost", item, {
                ability,
                stage,
                targetStat: stat
            });
        }
    }
}

for (let mask = 0; mask < 32; mask++) {
    add("starf_subsets", "starfberry", {
        mask
    });
}

for (const focusEnergy of [false, true]) {
    add("focus_energy", "lansatberry", {
        focusEnergy
    });
}

for (const item of SUPPORTED) {
    for (const mode of [
        "klutz",
        "embargo"
    ]) {
        add("suppression", item, {
            status: statusBerries[item] ?? "",
            confused:
                item === "persimberry" ||
                item === "lumberry",
            ability:
                mode === "klutz"
                    ? "Klutz"
                    : "Torrent",
            embargo: mode === "embargo"
        });
    }
}

for (const item of SUPPORTED) {
    add("eligible_control", item, {
        status: statusBerries[item] ?? "",
        confused:
            item === "persimberry" ||
            item === "lumberry"
    });
}

for (const item of Object.keys(statBerries)) {
    for (const hpMode of [
        "half",
        "above_half"
    ]) {
        add("gluttony_threshold", item, {
            ability: "Gluttony",
            hpMode
        });
    }
}

for (const item of [
    "", "leftovers", "lifeorb", "focussash"
]) {
    add("non_berry", item);
}

function setHP(pokemon, mode) {
    const max = pokemon.maxhp;

    const values = {
        one: 1,
        half: Math.floor(max / 2),
        above_half: Math.floor(max / 2) + 1,
        quarter: Math.floor(max / 4),
        above_quarter:
            Math.floor(max / 4) + 1,
        full: max
    };

    pokemon.hp = mode
        ? values[mode]
        : 30;

    assert.ok(pokemon.hp >= 1);
    assert.ok(pokemon.hp <= max);
}

function prepare(battle, options) {
    const target = battle.p1.active[0];

    setHP(target, options.hpMode);

    if (options.status) {
        target.status = options.status;

        target.statusState = {
            id: options.status,
            target
        };

        if (options.status === "tox") {
            target.statusState.stage = 4;
        }

        if (options.status === "slp") {
            target.statusState.time = 3;
            target.statusState.startTime = 3;
        }
    }

    if (options.confused) {
        assert.equal(
            target.addVolatile("confusion"),
            true
        );

        target.volatiles.confusion.time = 3;
    }

    if (options.focusEnergy) {
        assert.equal(
            target.addVolatile("focusenergy"),
            true
        );
    }

    if (options.embargo) {
        assert.equal(
            target.addVolatile("embargo"),
            true
        );
    }

    if (options.stage !== undefined) {
        if (options.targetStat) {
            target.boosts[options.targetStat] =
                options.stage;
        } else {
            for (const stat of stats.slice(0, 5)) {
                target.boosts[stat] =
                    options.stage;
            }
        }
    }

    if (options.mask !== undefined) {
        for (let i = 0; i < 5; i++) {
            target.boosts[stats[i]] =
                options.mask & (1 << i)
                    ? 5
                    : 6;
        }

        target.boosts.accuracy = -2;
        target.boosts.evasion = 2;
    }

    // Install the item only after fixture setup.
    // Avoid triggering it during setup.

    target.item = options.item;

    target.itemState = {
        id: options.item,
        target
    };

    return target;
}

function runScenario(options, index, trial) {
    const seed = [
        1000 + index,
        2000 + trial,
        3000 + index * 3,
        4000 + trial * 7
    ];

    const battle = new Battle({
        formatid: "gen4customgame",
        seed,
        send() {}
    });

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

        if (
            battle.requestState === "teampreview"
        ) {
            battle.makeChoices(
                "team 1",
                "team 1"
            );
        }

        battle.makeChoices("move 1", "move 1");

        const target = prepare(battle, options);
        const before = snapshot(target);

        const input = {
            state: before,
            boundary: "update",
            externalConsumptionBlocked: false,
            externalBoostInteraction: false,
            confusionResolution:
                options.confusionResolution ??
                "not_required"
        };

        const original = structuredClone(input);

        const prediction =
            evaluateBerryConsumption(input);

        assert.deepEqual(input, original);

        assert.equal(
            prediction.diagnosticOnly,
            true
        );

        for (const key of [
            "liveStateMutationApplied",
            "executionAuthorized",
            "formalEvidenceAuthorized",
            "productionSelectionAuthorized",
            "naturalTriggerTimingCalculated",
            "effectiveStatCalculated",
            "criticalHitChanceCalculated",
            "turnOutcomeCalculated",
            "battleResultCalculated"
        ]) {
            assert.equal(prediction[key], false);
        }

        battle.runEvent("Update", target);

        const after = snapshot(target);

        const consumed =
            before.item !== "" &&
            after.item === "";

        const errors = [];

        if (options.expectHeld) {
            if (
                prediction.status !== "held" ||
                prediction.reason !==
                    "new_confusion_resolution_required" ||
                prediction.outcomes.length !== 0
            ) {
                errors.push(
                    "expected_confusion_hold"
                );
            }

            if (
                !consumed ||
                !after.confused ||
                after.currentHP <= before.currentHP
            ) {
                errors.push(
                    "reference_confusion_not_started"
                );
            }

            return {
                errors,
                expectedHeld: true,
                consumed,
                before,
                after,
                prediction
            };
        }

        if (prediction.status !== "evaluated") {
            errors.push("unexpected_held");

            return {
                errors,
                before,
                after,
                prediction,
                consumed
            };
        }

        const branches = prediction.outcomes;

        if (
            Math.abs(
                prediction.probabilitySum - 1
            ) > 1e-12
        ) {
            errors.push("probability_sum");
        }

        const matching = branches.filter(
            branch => {
                try {
                    assert.deepEqual(
                        branch.state,
                        after
                    );

                    return true;
                } catch {
                    return false;
                }
            }
        );

        if (matching.length !== 1) {
            errors.push("state_transition");
        }

        for (const branch of branches) {
            if (branch.itemConsumed !== consumed) {
                errors.push("item_consumption");
            }

            if (
                branch.consumedItem !==
                (consumed ? before.item : null)
            ) {
                errors.push("consumed_item_identity");
            }

            if (
                Math.abs(
                    branch.probability -
                    1 / branches.length
                ) > 1e-12
            ) {
                errors.push("branch_probability");
            }

            if (
                branch.state.boosts.accuracy !==
                    before.boosts.accuracy ||
                branch.state.boosts.evasion !==
                    before.boosts.evasion
            ) {
                errors.push("excluded_boost_stats");
            }

            if (branch.itemConsumed) {
                const repeated =
                    evaluateBerryConsumption({
                        ...input,
                        state: branch.state
                    });

                if (
                    repeated.status !== "evaluated" ||
                    repeated.outcomes.length !== 1 ||
                    repeated.outcomes[0].itemConsumed
                ) {
                    errors.push("repeat_consumption");
                } else {
                    try {
                        assert.deepEqual(
                            repeated.outcomes[0].state,
                            branch.state
                        );
                    } catch {
                        errors.push("repeat_state");
                    }
                }
            }
        }

        // Verify that the reference does not
        // consume the same item again.

        battle.runEvent("Update", target);

        const repeatedReference = snapshot(target);

        try {
            assert.deepEqual(
                repeatedReference,
                after
            );
        } catch {
            errors.push("reference_repeat_state");
        }

        return {
            errors: [...new Set(errors)],
            consumed,
            branches: branches.length,
            before,
            after,
            prediction
        };
    } finally {
        battle.destroy();
    }
}

const totals = {
    comparisons: 0,
    matched: 0,
    mismatched: 0,
    errors: 0,
    expectedHeld: 0,
    unexpectedHeld: 0,
    consumed: 0,
    notConsumed: 0,
    branches: 0,
    repeatChecks: 0
};

const categories = {};
const failureGroups = new Map();
const trials = 8;

for (let index = 0;
    index < scenarios.length;
    index++) {

    const options = scenarios[index];

    categories[options.category] ??= {
        comparisons: 0,
        matched: 0,
        held: 0,
        failed: 0
    };

    const category =
        categories[options.category];

    for (let trial = 0;
        trial < trials;
        trial++) {

        totals.comparisons++;
        category.comparisons++;

        try {
            const result = runScenario(
                options,
                index,
                trial
            );

            if (result.consumed) {
                totals.consumed++;
            } else {
                totals.notConsumed++;
            }

            if (result.errors.length > 0) {
                totals.mismatched++;
                category.failed++;

                if (
                    result.errors.includes(
                        "unexpected_held"
                    )
                ) {
                    totals.unexpectedHeld++;
                }

                const key = [
                    options.category,
                    options.item,
                    result.errors.join(",")
                ].join("|");

                if (!failureGroups.has(key)) {
                    failureGroups.set(key, {
                        type: "mismatch",
                        options,
                        errors: result.errors,
                        before: result.before,
                        after: result.after,
                        prediction: result.prediction
                    });
                }

                continue;
            }

            if (result.expectedHeld) {
                totals.expectedHeld++;
                category.held++;
                continue;
            }

            totals.matched++;
            category.matched++;

            totals.branches += result.branches;

            if (result.consumed) {
                totals.repeatChecks +=
                    result.branches;
            }
        } catch (error) {
            totals.errors++;
            category.failed++;

            const key = [
                options.category,
                options.item,
                error.message
            ].join("|");

            if (!failureGroups.has(key)) {
                failureGroups.set(key, {
                    type: "runtime",
                    options,
                    message: error.message,
                    stack: error.stack
                });
            }
        }
    }
}

const accepted =
    totals.comparisons ===
        scenarios.length * trials &&
    totals.matched + totals.expectedHeld ===
        totals.comparisons &&
    totals.expectedHeld ===
        Object.keys(flavorNatures).length *
        trials &&
    totals.mismatched === 0 &&
    totals.errors === 0 &&
    totals.unexpectedHeld === 0 &&
    failureGroups.size === 0;

console.log(
    "Scenarios: " + scenarios.length
);

console.log("Trials per scenario: " + trials);

for (const [key, value] of
    Object.entries(totals)) {
    console.log(key + ": " + value);
}

console.log(
    "Scenario categories: " +
    Object.keys(categories).length
);

console.log(
    "Category results: " +
    JSON.stringify(categories)
);

console.log(
    "Unique failure groups: " +
    failureGroups.size
);

for (const failure of failureGroups.values()) {
    console.log(
        "REFERENCE_FAILURE " +
        JSON.stringify(failure)
    );
}

console.log(
    "BERRY_CONSUMPTION_REFERENCE: " +
    (accepted ? "PASS" : "HELD")
);

assert.equal(accepted, true);
assert.equal(scenarios.length, 424);
assert.equal(trials, 8);
assert.equal(totals.comparisons, 3392);
assert.equal(totals.matched, 3352);
assert.equal(totals.mismatched, 0);
assert.equal(totals.errors, 0);
assert.equal(totals.expectedHeld, 40);
assert.equal(totals.unexpectedHeld, 0);
assert.equal(totals.consumed, 1992);
assert.equal(totals.notConsumed, 1400);
assert.equal(totals.branches, 4224);
assert.equal(totals.repeatChecks, 2824);
assert.equal(failureGroups.size, 0);

const expectedCategoryResults = {
    recovery_threshold: [448,448,0],
    flavor_existing_confusion: [40,40,0],
    flavor_new_confusion: [40,0,40],
    flavor_own_tempo: [40,40,0],
    status_matrix: [784,784,0],
    pinch_threshold: [448,448,0],
    stored_boost: [672,672,0],
    starf_subsets: [256,256,0],
    focus_energy: [16,16,0],
    suppression: [336,336,0],
    eligible_control: [168,168,0],
    gluttony_threshold: [112,112,0],
    non_berry: [32,32,0]
};

assert.equal(Object.keys(categories).length, 13);

for (const [name, values] of
    Object.entries(expectedCategoryResults)) {

    assert.deepEqual(categories[name], {
        comparisons: values[0],
        matched: values[1],
        held: values[2],
        failed: 0
    });
}
