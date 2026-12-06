"use strict";

const assert = require("node:assert/strict");

const {
    STATS,
    calculateStatBerryEffect
} = require("../src/gen4_berry_stat_effect");

const mapping = {
    liechiberry: "atk",
    ganlonberry: "def",
    salacberry: "spe",
    petayaberry: "spa",
    apicotberry: "spd"
};

const berries = [
    ...Object.keys(mapping),
    "lansatberry",
    "starfberry"
];

let passed = 0;
let stageChecks = 0;
let subsetChecks = 0;
let candidateChecks = 0;
let starfStageChecks = 0;
let thresholdChecks = 0;

function fixture(overrides = {}) {
    return {
        currentHP: 30,
        maxHP: 154,
        item: "liechiberry",
        ability: "Torrent",
        abilitySuppressed: false,
        itemSuppressed: false,
        embargo: false,
        gluttonyActive: false,
        status: "",
        confused: false,
        boundary: "update",
        boosts: {
            atk: 0, def: 0, spa: 0,
            spd: 0, spe: 0,
            accuracy: 0, evasion: 0
        },
        focusEnergy: false,
        externalConsumptionBlocked: false,
        externalBoostInteraction: false,
        ...overrides
    };
}

function check(name, callback) {
    try {
        callback();
        passed++;
    } catch (error) {
        error.message = name + ": " + error.message;
        throw error;
    }
}

function evaluate(overrides = {}) {
    const input = fixture(overrides);
    const original = structuredClone(input);

    const output = calculateStatBerryEffect(input);

    assert.deepEqual(input, original);
    assert.equal(output.diagnosticOnly, true);

    for (const key of [
        "effectiveStatCalculated",
        "criticalHitChanceCalculated",
        "effectApplied",
        "itemConsumed",
        "stateMutationApplied",
        "executionAuthorized",
        "formalEvidenceAuthorized",
        "productionSelectionAuthorized",
        "turnOutcomeCalculated",
        "battleResultCalculated"
    ]) {
        assert.equal(output[key], false, key);
    }

    if (output.status === "evaluated") {
        assert.ok(
            Math.abs(output.probabilitySum - 1) < 1e-12
        );

        assert.ok(output.outcomes.length >= 1);

        for (const branch of output.outcomes) {
            assert.ok(branch.probability > 0);
            assert.ok(branch.probability <= 1);

            assert.deepEqual(
                branch.beforeBoosts,
                input.boosts
            );

            assert.equal(
                branch.afterBoosts.accuracy,
                input.boosts.accuracy
            );

            assert.equal(
                branch.afterBoosts.evasion,
                input.boosts.evasion
            );

            for (const stage of
                Object.values(branch.afterBoosts)) {
                assert.ok(
                    Number.isInteger(stage) &&
                    stage >= -6 &&
                    stage <= 6
                );
            }
        }
    }

    return output;
}

function assertNoEffect(output, consumed) {
    assert.equal(output.status, "evaluated");
    assert.equal(
        output.itemConsumptionRequired,
        consumed
    );

    assert.equal(output.outcomes.length, 1);

    const branch = output.outcomes[0];

    assert.equal(branch.effectChanged, false);
    assert.equal(branch.actualBoost, 0);

    assert.deepEqual(
        branch.beforeBoosts,
        branch.afterBoosts
    );
}

check("all fixed berry stages and Simple", () => {
    for (const [item, stat] of
        Object.entries(mapping)) {
        for (let stage = -6; stage <= 6; stage++) {
            for (const ability of [
                "Torrent", "Simple"
            ]) {
                const boosts = fixture().boosts;
                boosts[stat] = stage;

                const output = evaluate({
                    item,
                    ability,
                    boosts
                });

                assert.equal(
                    output.status,
                    "evaluated"
                );

                assert.equal(
                    output.itemConsumptionRequired,
                    true
                );

                assert.equal(output.outcomes.length, 1);

                const branch = output.outcomes[0];

                assert.equal(branch.selectedStat, stat);
                assert.equal(branch.requestedBoost, 1);

                assert.equal(
                    branch.afterBoosts[stat],
                    Math.min(6, stage + 1)
                );

                assert.equal(
                    branch.actualBoost,
                    stage === 6 ? 0 : 1
                );

                for (const other of STATS) {
                    if (other !== stat) {
                        assert.equal(
                            branch.afterBoosts[other],
                            boosts[other]
                        );
                    }
                }

                stageChecks++;
            }
        }
    }

    assert.equal(stageChecks, 130);
});

check("all Starf subsets", () => {
    for (let mask = 0; mask < 32; mask++) {
        const boosts = fixture().boosts;

        for (let i = 0; i < STATS.length; i++) {
            boosts[STATS[i]] =
                mask & (1 << i) ? 0 : 6;
        }

        const expected = STATS.filter(
            stat => boosts[stat] < 6
        );

        const output = evaluate({
            item: "starfberry",
            boosts
        });

        assert.equal(output.status, "evaluated");
        assert.equal(
            output.itemConsumptionRequired,
            true
        );

        assert.deepEqual(
            output.eligibleStats,
            expected
        );

        if (expected.length === 0) {
            assertNoEffect(output, true);
        } else {
            assert.equal(
                output.outcomes.length,
                expected.length
            );

            assert.deepEqual(
                output.outcomes.map(
                    branch => branch.selectedStat
                ),
                expected
            );

            for (const branch of output.outcomes) {
                assert.equal(
                    branch.probability,
                    1 / expected.length
                );

                assert.equal(branch.actualBoost, 2);

                for (const stat of STATS) {
                    assert.equal(
                        branch.afterBoosts[stat],
                        boosts[stat] +
                            (stat === branch.selectedStat
                                ? 2 : 0)
                    );
                }

                candidateChecks++;
            }
        }

        subsetChecks++;
    }

    assert.equal(subsetChecks, 32);
    assert.equal(candidateChecks, 80);
});

check("Starf every stored stage", () => {
    for (const stat of STATS) {
        for (let stage = -6; stage <= 6; stage++) {
            for (const ability of [
                "Torrent", "Simple"
            ]) {
                const boosts = fixture().boosts;

                for (const key of STATS) {
                    boosts[key] = 6;
                }

                boosts[stat] = stage;

                const output = evaluate({
                    item: "starfberry",
                    ability,
                    boosts
                });

                assert.equal(
                    output.status,
                    "evaluated"
                );

                assert.equal(
                    output.itemConsumptionRequired,
                    true
                );

                assert.equal(output.outcomes.length, 1);

                const branch = output.outcomes[0];

                assert.equal(
                    branch.afterBoosts[stat],
                    Math.min(6, stage + 2)
                );

                if (stage === 6) {
                    assertNoEffect(output, true);
                } else {
                    assert.equal(
                        branch.selectedStat,
                        stat
                    );

                    assert.equal(
                        branch.actualBoost,
                        Math.min(2, 6 - stage)
                    );
                }

                starfStageChecks++;
            }
        }
    }

    assert.equal(starfStageChecks, 130);
});

check("Lansat and existing Focus Energy", () => {
    for (const ability of [
        "Torrent", "Simple", "Super Luck", "Sniper"
    ]) {
        for (const focusEnergy of [false, true]) {
            const output = evaluate({
                item: "lansatberry",
                ability,
                focusEnergy
            });

            assert.equal(output.status, "evaluated");
            assert.equal(
                output.itemConsumptionRequired,
                true
            );

            const branch = output.outcomes[0];

            assert.equal(
                branch.afterFocusEnergy,
                true
            );

            assert.equal(
                branch.focusEnergyAdded,
                !focusEnergy
            );

            assert.equal(
                branch.criticalRatioBonus,
                2
            );

            assert.equal(
                branch.effectChanged,
                !focusEnergy
            );

            assert.deepEqual(
                branch.beforeBoosts,
                branch.afterBoosts
            );
        }
    }
});

check("HP thresholds and Gluttony", () => {
    for (const item of berries) {
        for (const maxHP of [153, 154, 714]) {
            for (let currentHP = 0;
                currentHP <= maxHP;
                currentHP++
            ) {
                for (const mode of [
                    {
                        ability: "Torrent",
                        gluttonyActive: false,
                        denominator: 4
                    },
                    {
                        ability: "Gluttony",
                        gluttonyActive: true,
                        denominator: 2
                    },
                    {
                        ability: "Gluttony",
                        gluttonyActive: false,
                        denominator: 4
                    }
                ]) {
                    const output = evaluate({
                        item,
                        currentHP,
                        maxHP,
                        ability: mode.ability,
                        gluttonyActive:
                            mode.gluttonyActive
                    });

                    assert.equal(
                        output.status,
                        "evaluated"
                    );

                    assert.equal(
                        output.itemConsumptionRequired,
                        currentHP > 0 &&
                        currentHP * mode.denominator <=
                            maxHP
                    );

                    thresholdChecks++;
                }
            }
        }
    }

    assert.equal(thresholdChecks, 21504);
});

check("suppression and external consumption", () => {
    for (const item of berries) {
        for (const mode of [
            {ability: "Klutz"},
            {embargo: true},
            {itemSuppressed: true},
            {externalConsumptionBlocked: true},
            {currentHP: 0},
            {boundary: "after_set_status"}
        ]) {
            assertNoEffect(
                evaluate({item, ...mode}),
                false
            );
        }
    }
});

check("suppressed Klutz permits consumption", () => {
    for (const item of berries) {
        const output = evaluate({
            item,
            ability: "Klutz",
            abilitySuppressed: true
        });

        assert.equal(output.status, "evaluated");

        assert.equal(
            output.itemConsumptionRequired,
            true
        );
    }
});

check("unknown external interactions held", () => {
    for (const value of [
        true, null, undefined, "unknown"
    ]) {
        const output = evaluate({
            externalBoostInteraction: value
        });

        assert.equal(output.status, "held");
        assert.equal(output.outcomes.length, 0);
    }
});

check("unknown consumption state held", () => {
    assert.equal(
        evaluate({
            externalConsumptionBlocked: undefined
        }).status,
        "held"
    );
});

check("invalid boosts held", () => {
    for (const boosts of [
        null,
        {},
        {...fixture().boosts, atk: 7},
        {...fixture().boosts, spe: -7},
        {...fixture().boosts, spa: 1.5},
        {...fixture().boosts, spd: "0"},
        {...fixture().boosts, unknown: 0}
    ]) {
        assert.equal(
            evaluate({boosts}).status,
            "held"
        );
    }
});

check("unknown Focus Energy held", () => {
    assert.equal(
        evaluate({
            focusEnergy: undefined
        }).status,
        "held"
    );
});

check("unknown eligibility held", () => {
    assert.equal(
        evaluate({
            embargo: undefined
        }).status,
        "held"
    );
});

check("unsupported berry held", () => {
    assert.equal(
        evaluate({
            item: "sitrusberry"
        }).status,
        "held"
    );
});

check("unsupported input held", () => {
    assert.equal(
        evaluate({
            unexpected: true
        }).status,
        "held"
    );
});

check("invalid input held", () => {
    for (const input of [
        null, undefined, [], 1, "invalid"
    ]) {
        assert.equal(
            calculateStatBerryEffect(input).status,
            "held"
        );
    }
});

check("branch independence", () => {
    const output = evaluate({
        item: "starfberry"
    });

    output.outcomes[0].afterBoosts.atk = -6;

    for (const branch of output.outcomes.slice(1)) {
        assert.equal(branch.afterBoosts.atk, 0);
    }

    assert.equal(
        output.outcomes[0].beforeBoosts.atk,
        0
    );
});

check("deterministic immutable calculation", () => {
    for (let i = 0; i < 300; i++) {
        const input = fixture({
            item: berries[i % berries.length],
            currentHP: i % 155,
            focusEnergy: i % 2 === 0
        });

        for (let j = 0; j < STATS.length; j++) {
            input.boosts[STATS[j]] =
                (i + j) % 13 - 6;
        }

        const original = structuredClone(input);

        assert.deepEqual(
            calculateStatBerryEffect(input),
            calculateStatBerryEffect(input)
        );

        assert.deepEqual(input, original);
    }
});

console.log("Core tests passed: " + passed);
console.log("Supported berries: " + berries.length);
console.log("Fixed stage checks: " + stageChecks);
console.log("Starf subsets: " + subsetChecks + "/32");
console.log("Starf candidates: " + candidateChecks + "/80");
console.log("Starf stage checks: " + starfStageChecks);
console.log("HP threshold checks: " + thresholdChecks);
console.log("Deterministic checks: 300/300 PASS");
console.log("STAT_BERRY_EFFECT_TEST: PASS");
