"use strict";

const assert = require("node:assert/strict");

const {
    evaluateBerryConsumption
} = require("../src/gen4_berry_consumption");

const flavors = {
    figyberry: "Modest",
    wikiberry: "Adamant",
    magoberry: "Brave",
    aguavberry: "Naughty",
    iapapaberry: "Lonely"
};

let core = 0;
let flavorChecks = 0;
let branchChecks = 0;
let repeatChecks = 0;
let existingChecks = 0;
let suppressionChecks = 0;
let compatibilityChecks = 0;

function state(item = "figyberry", nature = "Modest", extra = {}) {
    return {
        currentHP: 30,
        maxHP: 154,
        baseMaxHP: 154,
        item,
        ability: "Torrent",
        nature,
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
        ...extra
    };
}

function input(target, extra = {}) {
    return {
        state: target,
        boundary: "update",
        externalConsumptionBlocked: false,
        externalBoostInteraction: false,
        confusionResolution: "resolve",
        ...extra
    };
}

function evaluate(target, extra = {}) {
    const request = input(target, extra);
    const original = structuredClone(request);
    const output = evaluateBerryConsumption(request);

    assert.deepEqual(request, original);
    assert.equal(output.diagnosticOnly, true);

    for (const key of [
        "liveStateMutationApplied",
        "executionAuthorized",
        "formalEvidenceAuthorized",
        "productionSelectionAuthorized",
        "naturalTriggerTimingCalculated",
        "turnOutcomeCalculated",
        "battleResultCalculated"
    ]) {
        assert.equal(output[key], false);
    }

    if (output.status === "evaluated") {
        assert.ok(
            Math.abs(output.probabilitySum - 1) < 1e-12
        );

        assert.ok(output.outcomes.length > 0);

        for (const branch of output.outcomes) {
            assert.ok(branch.probability > 0);
            assert.ok(branch.probability <= 1);
        }
    } else {
        assert.equal(output.outcomes.length, 0);
    }

    return output;
}

function check(name, fn) {
    try {
        fn();
        core++;
    } catch (error) {
        error.message = name + ": " + error.message;
        throw error;
    }
}

function assertFourBranches(output) {
    assert.equal(output.status, "evaluated");
    assert.equal(output.outcomes.length, 4);

    assert.deepEqual(
        output.outcomes.map(
            branch => branch.state.confusionState.time
        ),
        [2,3,4,5]
    );

    for (const branch of output.outcomes) {
        assert.equal(branch.probability, 0.25);
        assert.equal(branch.state.confused, true);
        assert.equal(branch.confusionApplied, true);
        assert.equal(branch.confusionChanged, true);
        assert.equal(branch.confusionBlocked, false);
        assert.equal(branch.state.item, "");
        assert.equal(branch.itemConsumed, true);
    }
}

check("all five flavor berries", () => {
    for (const [item, nature] of Object.entries(flavors)) {
        const output = evaluate(state(item, nature));

        assertFourBranches(output);

        for (const branch of output.outcomes) {
            assert.equal(branch.consumedItem, item);
            assert.equal(branch.state.currentHP, 49);
            assert.equal(branch.hpChange, 19);
            assert.equal(branch.actualHealing, 19);
            assert.equal(branch.requestedHealing, 19);
            assert.equal(branch.confusionRequested, true);

            branchChecks++;

            const repeated = evaluate(branch.state);

            assert.equal(repeated.status, "evaluated");
            assert.equal(repeated.outcomes.length, 1);
            assert.equal(
                repeated.outcomes[0].itemConsumed,
                false
            );

            assert.deepEqual(
                repeated.outcomes[0].state,
                branch.state
            );

            repeatChecks++;
        }

        flavorChecks++;
    }
});

check("existing confusion preserved", () => {
    for (const [item, nature] of Object.entries(flavors)) {
        for (let time = 1; time <= 5; time++) {
            const output = evaluate(state(item, nature, {
                confused: true,
                confusionState: {time}
            }));

            assert.equal(output.status, "evaluated");
            assert.equal(output.outcomes.length, 1);

            const branch = output.outcomes[0];

            assert.deepEqual(
                branch.state.confusionState,
                {time}
            );

            assert.equal(branch.state.currentHP, 49);
            assert.equal(branch.itemConsumed, true);
            assert.equal(branch.confusionAlreadyActive, true);
            assert.equal(branch.confusionChanged, false);

            existingChecks++;
        }
    }
});

check("Own Tempo prevents new confusion", () => {
    for (const [item, nature] of Object.entries(flavors)) {
        const output = evaluate(state(item, nature, {
            ability: "Own Tempo"
        }));

        assert.equal(output.status, "evaluated");
        assert.equal(output.outcomes.length, 1);

        const branch = output.outcomes[0];

        assert.equal(branch.state.confused, false);
        assert.equal(branch.state.confusionState, null);
        assert.equal(branch.state.currentHP, 49);
        assert.equal(branch.itemConsumed, true);
        assert.equal(branch.confusionBlocked, true);

        suppressionChecks++;
    }
});

check("suppressed Own Tempo permits confusion", () => {
    for (const [item, nature] of Object.entries(flavors)) {
        assertFourBranches(evaluate(state(item, nature, {
            ability: "Own Tempo",
            abilitySuppressed: true
        })));

        suppressionChecks++;
    }
});

check("item suppression prevents consumption", () => {
    for (const [item, nature] of Object.entries(flavors)) {
        for (const extra of [
            {itemSuppressed: true},
            {embargo: true},
            {ability: "Klutz"}
        ]) {
            const target = state(item, nature, extra);
            const output = evaluate(target);

            assert.equal(output.status, "evaluated");
            assert.equal(output.outcomes.length, 1);
            assert.equal(output.outcomes[0].itemConsumed, false);
            assert.deepEqual(output.outcomes[0].state, target);

            suppressionChecks++;
        }
    }
});

check("external consumption prevention", () => {
    const target = state();

    const output = evaluate(target, {
        externalConsumptionBlocked: true
    });

    assert.equal(output.status, "evaluated");
    assert.equal(output.outcomes.length, 1);
    assert.equal(output.outcomes[0].itemConsumed, false);
    assert.deepEqual(output.outcomes[0].state, target);
});

check("neutral nature", () => {
    for (const item of Object.keys(flavors)) {
        const output = evaluate(state(item, "Hardy"));

        assert.equal(output.status, "evaluated");
        assert.equal(output.outcomes.length, 1);
        assert.equal(output.outcomes[0].state.confused, false);
        assert.equal(output.outcomes[0].state.currentHP, 49);
        assert.equal(output.outcomes[0].itemConsumed, true);
    }
});

check("HP threshold", () => {
    assertFourBranches(evaluate(state(
        "figyberry", "Modest", {currentHP: 77}
    )));

    const target = state(
        "figyberry", "Modest", {currentHP: 78}
    );

    const output = evaluate(target);

    assert.equal(output.status, "evaluated");
    assert.equal(output.outcomes.length, 1);
    assert.deepEqual(output.outcomes[0].state, target);
    assert.equal(output.outcomes[0].itemConsumed, false);
});

check("fainted holder", () => {
    const target = state(
        "figyberry", "Modest", {currentHP: 0}
    );

    const output = evaluate(target);

    assert.equal(output.status, "evaluated");
    assert.equal(output.outcomes[0].itemConsumed, false);
    assert.deepEqual(output.outcomes[0].state, target);
});

check("legacy unresolved mode", () => {
    for (const [item, nature] of Object.entries(flavors)) {
        const output = evaluate(
            state(item, nature),
            {confusionResolution: "not_required"}
        );

        assert.equal(output.status, "held");
        assert.equal(
            output.reason,
            "new_confusion_resolution_required"
        );

        compatibilityChecks++;
    }
});

check("legacy externally blocked mode", () => {
    for (const [item, nature] of Object.entries(flavors)) {
        const output = evaluate(
            state(item, nature),
            {confusionResolution: "blocked"}
        );

        assert.equal(output.status, "evaluated");
        assert.equal(output.outcomes.length, 1);
        assert.equal(output.outcomes[0].state.confused, false);
        assert.equal(output.outcomes[0].itemConsumed, true);
        assert.equal(output.outcomes[0].confusionBlocked, true);

        compatibilityChecks++;
    }
});

check("unknown resolution held", () => {
    const output = evaluate(state(), {
        confusionResolution: "unknown"
    });

    assert.equal(output.status, "held");
});

check("non-flavor berry compatibility", () => {
    for (const item of [
        "oranberry",
        "sitrusberry",
        "lumberry",
        "persimberry",
        "liechiberry",
        "starfberry",
        "lansatberry",
        "leftovers",
        ""
    ]) {
        const target = state(item, "Hardy", {
            currentHP: 20,
            confused: true,
            confusionState: {time: 3}
        });

        assert.deepEqual(
            evaluate(target),
            evaluate(target, {
                confusionResolution: "not_required"
            })
        );

        compatibilityChecks++;
    }
});

check("branch independence", () => {
    const output = evaluate(state());

    output.outcomes[0].state.confusionState.time = 1;
    output.outcomes[0].state.boosts.atk = 6;

    assert.equal(
        output.outcomes[1].state.confusionState.time,
        3
    );

    assert.equal(output.outcomes[1].state.boosts.atk, 0);
});

check("other state preserved", () => {
    const target = state("figyberry", "Modest", {
        status: "tox",
        toxicCounter: 4,
        focusEnergy: true
    });

    target.boosts.atk = 2;

    const output = evaluate(target);

    assertFourBranches(output);

    for (const branch of output.outcomes) {
        assert.equal(branch.state.status, "tox");
        assert.equal(branch.state.toxicCounter, 4);
        assert.equal(branch.state.focusEnergy, true);
        assert.equal(branch.state.boosts.atk, 2);
    }
});

check("deterministic transitions", () => {
    for (let i = 0; i < 300; i++) {
        const [item, nature] =
            Object.entries(flavors)[i % 5];

        const target = state(item, nature, {
            currentHP: i % 77 + 1
        });

        assert.deepEqual(
            evaluate(target),
            evaluate(target)
        );
    }
});

assert.equal(core, 16);
assert.equal(flavorChecks, 5);
assert.equal(branchChecks, 20);
assert.equal(repeatChecks, 20);
assert.equal(existingChecks, 25);
assert.equal(suppressionChecks, 25);
assert.equal(compatibilityChecks, 19);

console.log("Core tests: 16/16 PASS");
console.log("Flavor berries: 5/5 PASS");
console.log("New confusion branches: 20/20 PASS");
console.log("Repeat prevention: 20/20 PASS");
console.log("Existing confusion: 25/25 PASS");
console.log("Suppression checks: 25/25 PASS");
console.log("Compatibility checks: 19/19 PASS");
console.log("Deterministic checks: 300/300 PASS");
console.log("BERRY_CONFUSION_INTEGRATION_TEST: PASS");
