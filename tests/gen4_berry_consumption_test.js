"use strict";

const assert = require("node:assert/strict");

const {
    SUPPORTED,
    evaluateBerryConsumption
} = require("../src/gen4_berry_consumption");

const recovery = [
    "oranberry", "sitrusberry", "figyberry",
    "wikiberry", "magoberry", "aguavberry",
    "iapapaberry"
];

const statusFixtures = {
    chestoberry: {
        status: "slp",
        sleepState: {time: 2}
    },
    cheriberry: {status: "par"},
    pechaberry: {
        status: "tox",
        toxicCounter: 4
    },
    rawstberry: {status: "brn"},
    aspearberry: {status: "frz"},
    persimberry: {
        confused: true,
        confusionState: {time: 3}
    },
    lumberry: {
        status: "tox",
        toxicCounter: 5,
        confused: true,
        confusionState: {time: 2}
    }
};

const statBerries = {
    liechiberry: "atk",
    ganlonberry: "def",
    salacberry: "spe",
    petayaberry: "spa",
    apicotberry: "spd"
};

let passed = 0;
let supportedChecks = 0;
let repeatChecks = 0;
let suppressionChecks = 0;
let subsetChecks = 0;

function fixture(overrides = {}, options = {}) {
    return {
        state: {
            currentHP: 30,
            maxHP: 154,
            baseMaxHP: 154,
            item: "sitrusberry",
            ability: "Torrent",
            nature: "Hardy",
            abilitySuppressed: false,
            itemSuppressed: false,
            embargo: false,
            gluttonyActive: false,
            status: "",
            toxicCounter: 0,
            sleepState: null,
            confused: false,
            confusionState: null,
            boosts: {
                atk: 0, def: 0, spa: 0,
                spd: 0, spe: 0,
                accuracy: 0, evasion: 0
            },
            focusEnergy: false,
            ...overrides
        },
        boundary: "update",
        externalConsumptionBlocked: false,
        externalBoostInteraction: false,
        confusionResolution: "not_required",
        ...options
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

function evaluate(input) {
    const original = structuredClone(input);
    const output = evaluateBerryConsumption(input);

    assert.deepEqual(input, original);

    assert.equal(output.diagnosticOnly, true);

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
        assert.equal(output[key], false);
    }

    if (output.status === "evaluated") {
        assert.ok(
            Math.abs(output.probabilitySum - 1) <
                1e-12
        );

        for (const branch of output.outcomes) {
            assert.ok(branch.probability > 0);

            assert.equal(
                branch.state.maxHP,
                input.state.maxHP
            );

            assert.equal(
                branch.state.baseMaxHP,
                input.state.baseMaxHP
            );

            if (branch.itemConsumed) {
                assert.equal(branch.state.item, "");
                assert.equal(
                    branch.consumedItem,
                    input.state.item
                );
            } else {
                assert.deepEqual(
                    branch.state,
                    input.state
                );
            }
        }
    }

    return output;
}

function assertConsumed(output) {
    assert.equal(output.status, "evaluated");

    for (const branch of output.outcomes) {
        assert.equal(branch.itemConsumed, true);
        assert.equal(branch.state.item, "");
    }
}

function assertUnchanged(input) {
    const output = evaluate(input);

    assert.equal(output.status, "evaluated");
    assert.equal(output.outcomes.length, 1);

    const branch = output.outcomes[0];

    assert.equal(branch.itemConsumed, false);
    assert.deepEqual(branch.state, input.state);
}

check("supported inventory", () => {
    assert.equal(SUPPORTED.length, 21);
    assert.equal(new Set(SUPPORTED).size, 21);
});

check("all 21 berries and repeat prevention", () => {
    for (const item of SUPPORTED) {
        const input = fixture({
            item,
            ...(statusFixtures[item] ?? {})
        });

        const output = evaluate(input);

        assertConsumed(output);
        supportedChecks++;

        for (const branch of output.outcomes) {
            assertUnchanged({
                ...input,
                state: branch.state
            });

            repeatChecks++;
        }
    }

    assert.equal(supportedChecks, 21);
    assert.equal(repeatChecks, 25);
});

check("all recovery amounts", () => {
    for (const item of recovery) {
        const output = evaluate(fixture({item}));

        assertConsumed(output);

        const expected = item === "oranberry"
            ? 10
            : item === "sitrusberry"
                ? 38
                : 19;

        assert.equal(
            output.outcomes[0].state.currentHP,
            30 + expected
        );
    }
});

check("base max HP distinction", () => {
    const output = evaluate(fixture({
        item: "sitrusberry",
        baseMaxHP: 200
    }));

    assertConsumed(output);

    assert.equal(
        output.outcomes[0].state.currentHP,
        80
    );
});

check("healing capped at max HP", () => {
    const output = evaluate(fixture({
        currentHP: 1,
        maxHP: 2,
        baseMaxHP: 2,
        item: "oranberry"
    }));

    assertConsumed(output);

    assert.equal(
        output.outcomes[0].state.currentHP,
        2
    );
});

check("new confusion must be resolved", () => {
    const output = evaluate(fixture({
        item: "figyberry",
        nature: "Modest"
    }));

    assert.equal(output.status, "held");

    assert.equal(
        output.reason,
        "new_confusion_resolution_required"
    );

    assert.equal(output.outcomes.length, 0);
});

check("confirmed confusion prevention", () => {
    const output = evaluate(fixture({
        item: "figyberry",
        nature: "Modest"
    }, {
        confusionResolution: "blocked"
    }));

    assertConsumed(output);

    assert.equal(
        output.outcomes[0].state.currentHP,
        49
    );

    assert.equal(
        output.outcomes[0].state.confused,
        false
    );

    assert.equal(
        output.outcomes[0].confusionBlocked,
        true
    );
});

check("existing confusion duration preserved", () => {
    const output = evaluate(fixture({
        item: "figyberry",
        nature: "Modest",
        confused: true,
        confusionState: {time: 2}
    }));

    assertConsumed(output);

    assert.deepEqual(
        output.outcomes[0].state.confusionState,
        {time: 2}
    );
});

check("all status cures", () => {
    for (const [item, values] of
        Object.entries(statusFixtures)) {
        const output = evaluate(fixture({
            item,
            ...values
        }));

        assertConsumed(output);

        const state = output.outcomes[0].state;

        assert.equal(state.status, "");
        assert.equal(state.toxicCounter, 0);
        assert.equal(state.sleepState, null);
        assert.equal(state.confused, false);
        assert.equal(state.confusionState, null);
    }
});

check("Persim preserves major status", () => {
    const output = evaluate(fixture({
        item: "persimberry",
        status: "tox",
        toxicCounter: 4,
        confused: true,
        confusionState: {time: 2}
    }));

    assertConsumed(output);

    const state = output.outcomes[0].state;

    assert.equal(state.status, "tox");
    assert.equal(state.toxicCounter, 4);
    assert.equal(state.confused, false);
    assert.equal(state.confusionState, null);
});

check("Chesto preserves confusion", () => {
    const output = evaluate(fixture({
        item: "chestoberry",
        status: "slp",
        sleepState: {time: 3},
        confused: true,
        confusionState: {time: 2}
    }));

    assertConsumed(output);

    const state = output.outcomes[0].state;

    assert.equal(state.status, "");
    assert.equal(state.sleepState, null);
    assert.equal(state.confused, true);

    assert.deepEqual(
        state.confusionState,
        {time: 2}
    );
});

check("Lum immediate status boundary", () => {
    const output = evaluate(fixture({
        item: "lumberry",
        status: "brn"
    }, {
        boundary: "after_set_status"
    }));

    assertConsumed(output);

    assert.equal(
        output.outcomes[0].state.status,
        ""
    );
});

check("other berries do not use Lum boundary", () => {
    for (const item of SUPPORTED) {
        if (item === "lumberry") {
            continue;
        }

        assertUnchanged(fixture({
            item,
            ...(statusFixtures[item] ?? {})
        }, {
            boundary: "after_set_status"
        }));
    }
});

check("fixed boosts including maximum", () => {
    for (const [item, stat] of
        Object.entries(statBerries)) {
        for (let stage = -6; stage <= 6; stage++) {
            const input = fixture({
                item,
                ability: "Simple"
            });

            input.state.boosts[stat] = stage;

            const output = evaluate(input);

            assertConsumed(output);

            assert.equal(
                output.outcomes[0].state.boosts[stat],
                Math.min(6, stage + 1)
            );
        }
    }
});

check("Lansat is not cumulative", () => {
    for (const focusEnergy of [false, true]) {
        const output = evaluate(fixture({
            item: "lansatberry",
            focusEnergy
        }));

        assertConsumed(output);

        assert.equal(
            output.outcomes[0].state.focusEnergy,
            true
        );

        assert.equal(
            output.outcomes[0].criticalRatioBonus,
            2
        );
    }
});

check("all Starf candidate subsets", () => {
    const stats = ["atk", "def", "spa", "spd", "spe"];

    for (let mask = 0; mask < 32; mask++) {
        const input = fixture({
            item: "starfberry"
        });

        for (let i = 0; i < stats.length; i++) {
            input.state.boosts[stats[i]] =
                mask & (1 << i) ? 5 : 6;
        }

        const candidates = stats.filter(
            stat => input.state.boosts[stat] < 6
        );

        const output = evaluate(input);

        assertConsumed(output);

        assert.equal(
            output.outcomes.length,
            Math.max(1, candidates.length)
        );

        for (const branch of output.outcomes) {
            assert.equal(
                branch.probability,
                1 / Math.max(1, candidates.length)
            );

            if (candidates.length > 0) {
                assert.ok(
                    candidates.includes(
                        branch.selectedStat
                    )
                );

                assert.equal(branch.actualBoost, 1);
            } else {
                assert.equal(branch.actualBoost, 0);
            }
        }

        subsetChecks++;
    }

    assert.equal(subsetChecks, 32);
});

check("all suppression combinations", () => {
    for (const item of SUPPORTED) {
        for (const mode of [
            {ability: "Klutz"},
            {embargo: true},
            {itemSuppressed: true},
            {currentHP: 0}
        ]) {
            assertUnchanged(fixture({
                item,
                ...(statusFixtures[item] ?? {}),
                ...mode
            }));

            suppressionChecks++;
        }

        assertUnchanged(fixture({
            item,
            ...(statusFixtures[item] ?? {})
        }, {
            externalConsumptionBlocked: true
        }));

        suppressionChecks++;
    }

    assert.equal(suppressionChecks, 105);
});

check("Gluttony threshold", () => {
    for (const item of [
        ...Object.keys(statBerries),
        "lansatberry",
        "starfberry"
    ]) {
        assertConsumed(evaluate(fixture({
            item,
            currentHP: 77,
            ability: "Gluttony",
            gluttonyActive: true
        })));

        assertUnchanged(fixture({
            item,
            currentHP: 78,
            ability: "Gluttony",
            gluttonyActive: true
        }));
    }
});

check("no item and ordinary item", () => {
    for (const item of [
        "", "leftovers", "lifeorb", "focussash"
    ]) {
        assertUnchanged(fixture({item}));
    }
});

check("special berry triggers held", () => {
    for (const item of [
        "micleberry",
        "custapberry",
        "enigmaberry",
        "jabocaberry",
        "rowapberry"
    ]) {
        assert.equal(
            evaluate(fixture({item})).status,
            "held"
        );
    }
});

check("external boost interaction held", () => {
    assert.equal(
        evaluate(fixture({
            item: "starfberry"
        }, {
            externalBoostInteraction: true
        })).status,
        "held"
    );
});

check("invalid state held", () => {
    for (const values of [
        {currentHP: -1},
        {currentHP: 155},
        {maxHP: 715},
        {toxicCounter: 2},
        {status: "slp"},
        {confused: true},
        {confusionState: {time: 2}},
        {boosts: {}},
        {item: null},
        {embargo: "unknown"},
        {unexpected: true}
    ]) {
        assert.equal(
            evaluate(fixture(values)).status,
            "held"
        );
    }
});

check("branch independence", () => {
    const output = evaluate(fixture({
        item: "starfberry"
    }));

    assertConsumed(output);

    output.outcomes[0].state.boosts.atk = -6;

    for (const branch of output.outcomes.slice(1)) {
        assert.equal(branch.state.boosts.atk, 0);
    }
});

check("deterministic immutable transitions", () => {
    for (let i = 0; i < 300; i++) {
        const item = SUPPORTED[i % SUPPORTED.length];

        const input = fixture({
            item,
            currentHP: i % 155,
            ...(statusFixtures[item] ?? {})
        });

        const original = structuredClone(input);

        assert.deepEqual(
            evaluateBerryConsumption(input),
            evaluateBerryConsumption(input)
        );

        assert.deepEqual(input, original);
    }
});

console.log("Core tests passed: " + passed);
console.log("Supported berries: " + supportedChecks + "/21");
console.log("Repeat prevention: " + repeatChecks + "/25");
console.log("Suppression checks: " + suppressionChecks + "/105");
console.log("Starf subsets: " + subsetChecks + "/32");
console.log("Deterministic checks: 300/300 PASS");
console.log("BERRY_CONSUMPTION_TEST: PASS");
