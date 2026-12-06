"use strict";

const assert = require("node:assert/strict");
const {Battle, Teams} = require("pokemon-showdown");

const {
    calculateStatBerryEffect
} = require("../src/gen4_berry_stat_effect");

const aiTotals = {
    comparisons: 0,
    matched: 0,
    mismatched: 0,
    held: 0,
    branches: 0,
    randomComparisons: 0
};

const stats = ["atk", "def", "spa", "spd", "spe"];

const statBerries = {
    liechiberry: "atk",
    ganlonberry: "def",
    salacberry: "spe",
    petayaberry: "spa",
    apicotberry: "spd"
};

const berries = [
    ...Object.keys(statBerries),
    "lansatberry",
    "starfberry"
];

const scenarios = [];

function add(category, options) {
    scenarios.push({
        category,
        ability: "Torrent",
        embargo: false,
        hp: 30,
        focusEnergy: false,
        gluttonyActive: false,
        boosts: {},
        trials: 4,
        ...options
    });
}

// Every legal boost stage, including saturation.

for (const [item, stat] of Object.entries(statBerries)) {
    for (let stage = -6; stage <= 6; stage++) {
        for (const ability of ["Torrent", "Simple"]) {
            add("stat_stage", {
                item,
                stat,
                stage,
                ability,
                boosts: {[stat]: stage}
            });
        }
    }
}

// Consumption restrictions and HP thresholds.

for (const item of berries) {
    for (const mode of [
        {hp: 38},
        {hp: 39},
        {hp: 77},
        {hp: 78},
        {hp: 154},
        {ability: "Klutz"},
        {embargo: true},
        {
            hp: 77,
            ability: "Gluttony",
            gluttonyActive: true
        },
        {
            hp: 78,
            ability: "Gluttony",
            gluttonyActive: true
        },
        {
            hp: 77,
            ability: "Gluttony",
            gluttonyActive: false
        }
    ]) {
        add("eligibility", {
            item,
            ...mode
        });
    }
}

// Lansat with and without existing Focus Energy.

for (const ability of [
    "Torrent", "Simple", "Super Luck", "Sniper"
]) {
    for (const focusEnergy of [false, true]) {
        add("lansat", {
            item: "lansatberry",
            ability,
            focusEnergy
        });
    }
}

// Starf with every possible subset of eligible stats.

for (let mask = 0; mask < 32; mask++) {
    const boosts = {};

    for (let i = 0; i < stats.length; i++) {
        boosts[stats[i]] =
            mask & (1 << i) ? 0 : 6;
    }

    add("starf_subset", {
        item: "starfberry",
        boosts,
        mask,
        trials: 32
    });
}

// Starf near the upper limit and with Simple.

for (const stage of [-6, -1, 0, 4, 5, 6]) {
    for (const ability of ["Torrent", "Simple"]) {
        add("starf_stage", {
            item: "starfberry",
            ability,
            boosts: Object.fromEntries(
                stats.map(stat => [stat, stage])
            ),
            trials: 32
        });
    }
}

// Distribution observations.

add("starf_distribution", {
    item: "starfberry",
    trials: 1024
});

assert.equal(scenarios.length, 253);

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
        boosts: {...target.boosts},
        focusEnergy: Boolean(
            target.volatiles.focusenergy
        ),
        gluttonyActive: Boolean(
            target.abilityState.gluttony
        ),
        embargo: Boolean(
            target.volatiles.embargo
        )
    };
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

        assert.equal(target.maxhp, 154);

        target.hp = options.hp;

        for (const [stat, stage] of
            Object.entries(options.boosts)) {
            target.boosts[stat] = stage;
        }

        // Accuracy and evasion must not be
        // selected by Starf Berry.

        target.boosts.accuracy = 0;
        target.boosts.evasion = 0;

        if (options.focusEnergy) {
            target.addVolatile("focusenergy");
            assert.ok(target.volatiles.focusenergy);
        }

        if (options.embargo) {
            target.addVolatile("embargo", source);
            assert.ok(target.volatiles.embargo);
        }

        if (target.ability === "gluttony") {
            target.abilityState.gluttony =
                options.gluttonyActive;
        }

        target.item = options.item;
        target.itemState = {
            id: options.item,
            target
        };

        const before = snapshot(target);
        const logStart = battle.log.length;

        battle.runEvent("Update", target);

        const after = snapshot(target);
        const events = battle.log.slice(logStart);

        const consumed =
            before.item !== "" &&
            after.item === "";

        const denominator =
            before.ability === "gluttony" &&
            before.gluttonyActive ? 2 : 4;

        const expectedConsumption =
            before.hp > 0 &&
            before.hp * denominator <= before.maxHP &&
            before.ability !== "klutz" &&
            !before.embargo;

        const changed = Object.keys(before.boosts)
            .filter(stat =>
                before.boosts[stat] !==
                after.boosts[stat]
            );

        const eligibleStats = stats.filter(
            stat => before.boosts[stat] < 6
        );

        const mismatches = [];

        if (consumed !== expectedConsumption) {
            mismatches.push("consumption");
        }

        if (before.hp !== after.hp) {
            mismatches.push("hp_change");
        }

        if (
            changed.includes("accuracy") ||
            changed.includes("evasion")
        ) {
            mismatches.push("excluded_stat_changed");
        }

        for (const value of Object.values(after.boosts)) {
            if (
                !Number.isInteger(value) ||
                value < -6 ||
                value > 6
            ) {
                mismatches.push("stage_out_of_range");
            }
        }

        if (!consumed) {
            if (changed.length !== 0) {
                mismatches.push("boost_without_consumption");
            }

            if (
                before.focusEnergy !==
                after.focusEnergy
            ) {
                mismatches.push("focus_without_consumption");
            }
        }

        if (consumed && statBerries[options.item]) {
            const stat = statBerries[options.item];

            const expectedStage = Math.min(
                6,
                before.boosts[stat] + 1
            );

            if (after.boosts[stat] !== expectedStage) {
                mismatches.push("stat_stage");
            }

            if (changed.some(value => value !== stat)) {
                mismatches.push("unexpected_stat");
            }
        }

        if (consumed && options.item === "lansatberry") {
            if (!after.focusEnergy) {
                mismatches.push("focus_energy_missing");
            }

            if (changed.length !== 0) {
                mismatches.push("lansat_stat_change");
            }
        }

        if (consumed && options.item === "starfberry") {
            if (eligibleStats.length === 0) {
                if (changed.length !== 0) {
                    mismatches.push("starf_all_max");
                }
            } else {
                if (changed.length !== 1) {
                    mismatches.push("starf_change_count");
                } else {
                    const stat = changed[0];

                    if (!eligibleStats.includes(stat)) {
                        mismatches.push("starf_ineligible_stat");
                    }

                    const expectedStage = Math.min(
                        6,
                        before.boosts[stat] + 2
                    );

                    if (after.boosts[stat] !== expectedStage) {
                        mismatches.push("starf_stage");
                    }
                }
            }
        }

        if (options.item !== "lansatberry") {
            if (
                before.focusEnergy !==
                after.focusEnergy
            ) {
                mismatches.push("unexpected_focus_change");
            }
        }

        const input = {
            currentHP: before.hp,
            maxHP: before.maxHP,
            item: before.item,
            ability: before.ability,
            abilitySuppressed: false,
            itemSuppressed: false,
            embargo: before.embargo,
            gluttonyActive: before.gluttonyActive,
            status: "",
            confused: false,
            boundary: "update",
            boosts: {...before.boosts},
            focusEnergy: before.focusEnergy,
            externalConsumptionBlocked: false,
            externalBoostInteraction: false
        };

        const originalInput = structuredClone(input);

        const prediction =
            calculateStatBerryEffect(input);

        assert.deepEqual(input, originalInput);

        aiTotals.comparisons++;

        if (prediction.status !== "evaluated") {
            aiTotals.held++;
            mismatches.push("ai_prediction_held");
        } else {
            const aiErrors = [];

            if (
                prediction.itemConsumptionRequired !==
                consumed
            ) {
                aiErrors.push("ai_consumption");
            }

            if (
                Math.abs(prediction.probabilitySum - 1) >
                1e-12
            ) {
                aiErrors.push("ai_probability_sum");
            }

            if (
                !Array.isArray(prediction.outcomes) ||
                prediction.outcomes.length === 0
            ) {
                aiErrors.push("ai_missing_outcomes");
            } else {
                const actualMatches =
                    prediction.outcomes.filter(branch =>
                        Object.keys(after.boosts).every(
                            stat =>
                                branch.afterBoosts[stat] ===
                                after.boosts[stat]
                        ) &&
                        branch.afterFocusEnergy ===
                            after.focusEnergy
                    );

                if (actualMatches.length !== 1) {
                    aiErrors.push("ai_observed_outcome");
                }

                const expectedBranches =
                    consumed &&
                    options.item === "starfberry" &&
                    eligibleStats.length > 0
                        ? eligibleStats.length
                        : 1;

                if (
                    prediction.outcomes.length !==
                    expectedBranches
                ) {
                    aiErrors.push("ai_branch_count");
                }

                const observedCandidates = new Set();

                for (const branch of prediction.outcomes) {
                    aiTotals.branches++;

                    if (
                        Math.abs(
                            branch.probability -
                            1 / expectedBranches
                        ) > 1e-12
                    ) {
                        aiErrors.push(
                            "ai_branch_probability"
                        );
                    }

                    if (
                        branch.criticalRatioBonus !==
                        (branch.afterFocusEnergy ? 2 : 0)
                    ) {
                        aiErrors.push("ai_critical_bonus");
                    }

                    if (
                        branch.focusEnergyAdded !==
                        (
                            !before.focusEnergy &&
                            branch.afterFocusEnergy
                        )
                    ) {
                        aiErrors.push("ai_focus_added");
                    }

                    const branchChanges =
                        Object.keys(before.boosts)
                            .filter(stat =>
                                branch.afterBoosts[stat] !==
                                before.boosts[stat]
                            );

                    if (
                        branchChanges.includes("accuracy") ||
                        branchChanges.includes("evasion")
                    ) {
                        aiErrors.push(
                            "ai_excluded_stat"
                        );
                    }

                    if (
                        consumed &&
                        options.item === "starfberry" &&
                        eligibleStats.length > 0
                    ) {
                        const stat = branch.selectedStat;

                        if (
                            !eligibleStats.includes(stat) ||
                            observedCandidates.has(stat)
                        ) {
                            aiErrors.push(
                                "ai_candidate_support"
                            );
                        }

                        observedCandidates.add(stat);

                        if (
                            branch.requestedBoost !== 2 ||
                            branchChanges.length !== 1 ||
                            branchChanges[0] !== stat ||
                            branch.afterBoosts[stat] !==
                                Math.min(
                                    6,
                                    before.boosts[stat] + 2
                                )
                        ) {
                            aiErrors.push(
                                "ai_starf_effect"
                            );
                        }
                    }

                    if (
                        !consumed &&
                        (
                            branchChanges.length > 0 ||
                            branch.afterFocusEnergy !==
                                before.focusEnergy
                        )
                    ) {
                        aiErrors.push(
                            "ai_effect_without_consumption"
                        );
                    }

                    if (
                        branch.effectChanged !==
                        (
                            branchChanges.length > 0 ||
                            branch.afterFocusEnergy !==
                                before.focusEnergy
                        )
                    ) {
                        aiErrors.push(
                            "ai_effect_changed_flag"
                        );
                    }
                }

                if (
                    consumed &&
                    options.item === "starfberry" &&
                    eligibleStats.length > 0
                ) {
                    aiTotals.randomComparisons++;

                    if (
                        observedCandidates.size !==
                        eligibleStats.length
                    ) {
                        aiErrors.push(
                            "ai_candidate_coverage"
                        );
                    }
                }
            }

            if (
                prediction.diagnosticOnly !== true ||
                prediction.effectApplied !== false ||
                prediction.itemConsumed !== false ||
                prediction.stateMutationApplied !== false ||
                prediction.executionAuthorized !== false ||
                prediction.formalEvidenceAuthorized !== false ||
                prediction.productionSelectionAuthorized !== false ||
                prediction.effectiveStatCalculated !== false ||
                prediction.criticalHitChanceCalculated !== false
            ) {
                aiErrors.push("ai_authorization_boundary");
            }

            if (aiErrors.length > 0) {
                aiTotals.mismatched++;

                mismatches.push(
                    ...new Set(aiErrors)
                );
            } else {
                aiTotals.matched++;
            }
        }

        return {
            before,
            after,
            consumed,
            changed,
            eligibleStats,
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
    errors: 0,
    consumed: 0,
    notConsumed: 0,
    consumedWithoutEffect: 0,
    simpleComparisons: 0,
    lansatAlreadyActive: 0,
    starfAllMax: 0
};

const starfDistribution = Object.fromEntries(
    stats.map(stat => [stat, 0])
);

const subsetCoverage = {};
const failureGroups = new Set();

function failure(type, index, trial, detail) {
    const key = type + ":" + index;

    if (failureGroups.has(key)) {
        return;
    }

    failureGroups.add(key);

    console.log("REFERENCE_FAILURE " + JSON.stringify({
        type,
        index,
        trial,
        scenario: scenarios[index],
        detail
    }));
}

for (let index = 0; index < scenarios.length; index++) {
    const options = scenarios[index];

    for (let trial = 0; trial < options.trials; trial++) {
        totals.comparisons++;

        try {
            const result = runScenario(
                options,
                index,
                trial
            );

            if (result.consumed) {
                totals.consumed++;

                if (
                    result.changed.length === 0 &&
                    result.before.focusEnergy ===
                    result.after.focusEnergy
                ) {
                    totals.consumedWithoutEffect++;
                }
            } else {
                totals.notConsumed++;
            }

            if (options.ability === "Simple") {
                totals.simpleComparisons++;
            }

            if (
                options.item === "lansatberry" &&
                options.focusEnergy &&
                result.consumed
            ) {
                totals.lansatAlreadyActive++;
            }

            if (
                options.item === "starfberry" &&
                result.eligibleStats.length === 0 &&
                result.consumed
            ) {
                totals.starfAllMax++;
            }

            if (
                options.category === "starf_distribution" &&
                result.changed.length === 1
            ) {
                starfDistribution[result.changed[0]]++;
            }

            if (options.category === "starf_subset") {
                const entry = subsetCoverage[
                    options.mask
                ] ??= {
                    eligible: result.eligibleStats,
                    observed: {}
                };

                for (const stat of result.changed) {
                    entry.observed[stat] =
                        (entry.observed[stat] ?? 0) + 1;
                }
            }

            if (result.mismatches.length > 0) {
                totals.mismatched++;

                failure(
                    result.mismatches.join(","),
                    index,
                    trial,
                    result
                );
            } else {
                totals.matched++;
            }
        } catch (error) {
            totals.errors++;

            failure(
                "runtime_error",
                index,
                trial,
                {message: error.message}
            );
        }
    }
}

const expectedComparisons = scenarios.reduce(
    (sum, scenario) => sum + scenario.trials,
    0
);

let observedSubsetCandidates = 0;
let expectedSubsetCandidates = 0;

for (const entry of Object.values(subsetCoverage)) {
    expectedSubsetCandidates += entry.eligible.length;
    observedSubsetCandidates +=
        Object.keys(entry.observed).length;
}

const distributionTotal = Object.values(
    starfDistribution
).reduce((sum, count) => sum + count, 0);

const expectedFrequency = distributionTotal / 5;

const chiSquared = expectedFrequency > 0
    ? Object.values(starfDistribution).reduce(
        (sum, count) =>
            sum +
            (count - expectedFrequency) ** 2 /
            expectedFrequency,
        0
    )
    : null;

const accepted =
    totals.comparisons === expectedComparisons &&
    totals.matched === totals.comparisons &&
    totals.mismatched === 0 &&
    totals.errors === 0 &&
    totals.consumed + totals.notConsumed ===
        totals.comparisons &&
    totals.consumedWithoutEffect > 0 &&
    totals.lansatAlreadyActive > 0 &&
    totals.starfAllMax > 0 &&
    Object.keys(subsetCoverage).length === 32 &&
    distributionTotal === 1024 &&
    Object.values(starfDistribution).every(
        count => count > 0
    ) &&
    failureGroups.size === 0;

console.log("Scenarios: " + scenarios.length);
console.log("Total comparisons: " + totals.comparisons);
console.log("Matched comparisons: " + totals.matched);
console.log("Mismatched comparisons: " + totals.mismatched);
console.log("Runtime errors: " + totals.errors);
console.log("Consumed observations: " + totals.consumed);
console.log("Non-consumed observations: " + totals.notConsumed);
console.log("Consumed without effect: " + totals.consumedWithoutEffect);
console.log("Simple comparisons: " + totals.simpleComparisons);
console.log("Lansat already active: " + totals.lansatAlreadyActive);
console.log("Starf all stats max: " + totals.starfAllMax);
console.log("Starf subsets: " + Object.keys(subsetCoverage).length + "/32");
console.log("Starf candidate coverage: " + observedSubsetCandidates + "/" + expectedSubsetCandidates);
console.log("Starf distribution: " + JSON.stringify(starfDistribution));
console.log("Starf distribution samples: " + distributionTotal);
console.log("Starf chi-squared observation: " + chiSquared);
console.log("Unique failure groups: " + failureGroups.size);

console.log(
    "STAT_BERRY_REFERENCE: " +
    (accepted ? "PASS" : "HELD")
);

const aiAccepted =
    accepted &&
    aiTotals.comparisons === 3264 &&
    aiTotals.matched === 3264 &&
    aiTotals.mismatched === 0 &&
    aiTotals.held === 0 &&
    aiTotals.branches >= 3264 &&
    aiTotals.randomComparisons > 0;

console.log("AI comparisons: " + aiTotals.comparisons);
console.log("AI matched: " + aiTotals.matched);
console.log("AI mismatched: " + aiTotals.mismatched);
console.log("AI held: " + aiTotals.held);
console.log("AI branches checked: " + aiTotals.branches);
console.log("AI random comparisons: " + aiTotals.randomComparisons);

console.log(
    "STAT_EFFECT_REFERENCE: " +
    (aiAccepted ? "PASS" : "HELD")
);

assert.equal(accepted, true);
assert.equal(aiAccepted, true);
assert.equal(totals.comparisons, 3264);
assert.equal(totals.matched, 3264);
assert.equal(totals.mismatched, 0);
assert.equal(totals.errors, 0);
assert.equal(aiTotals.comparisons, 3264);
assert.equal(aiTotals.matched, 3264);
assert.equal(aiTotals.mismatched, 0);
assert.equal(aiTotals.held, 0);
assert.equal(aiTotals.branches, 10240);
assert.equal(aiTotals.randomComparisons, 2344);
assert.equal(failureGroups.size, 0);

assert.equal(
    new Set(scenarios.map(s => s.category)).size,
    6
);
