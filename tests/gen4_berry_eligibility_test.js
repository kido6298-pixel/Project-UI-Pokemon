"use strict";

const assert = require("node:assert/strict");

const {
    RECOVERY_BERRIES,
    STATUS_BERRIES,
    STAT_BERRIES,
    SUPPORTED_BERRIES,
    SPECIAL_TRIGGER_BERRIES,
    evaluateBerryEligibility
} = require("../src/gen4_berry_eligibility");

let passed = 0;
let boundaryChecks = 0;

function fixture(overrides = {}) {
    return {
        currentHP: 77,
        maxHP: 154,
        item: "Sitrus Berry",
        ability: "Torrent",
        abilitySuppressed: false,
        itemSuppressed: false,
        embargo: false,
        gluttonyActive: false,
        status: "",
        confused: false,
        boundary: "update",
        ...overrides
    };
}

function check(name, callback) {
    callback();
    passed++;
    console.log("PASS " + name);
}

function evaluate(overrides = {}) {
    const input = fixture(overrides);
    const before = structuredClone(input);

    const result = evaluateBerryEligibility(input);

    assert.deepEqual(input, before);
    assert.equal(result.diagnosticOnly, true);
    assert.equal(result.effectApplied, false);
    assert.equal(result.itemConsumed, false);
    assert.equal(result.probabilityCalculated, false);
    assert.equal(result.executionAuthorized, false);
    assert.equal(result.formalEvidenceAuthorized, false);
    assert.equal(result.productionSelectionAuthorized, false);

    return result;
}

function expect(overrides, eligible) {
    const result = evaluate(overrides);

    assert.equal(result.status, "evaluated");
    assert.equal(result.eligible, eligible);
    assert.equal(result.eligibilityCalculated, true);

    return result;
}

function expectHeld(overrides, reason) {
    const result = evaluate(overrides);

    assert.equal(result.status, "held");
    assert.equal(result.eligible, null);
    assert.equal(result.eligibilityCalculated, false);
    assert.equal(result.reason, reason);
}

check("supported berry inventory", () => {
    assert.equal(SUPPORTED_BERRIES.length, 21);
    assert.equal(new Set(SUPPORTED_BERRIES).size, 21);
    assert.equal(RECOVERY_BERRIES.length, 7);
    assert.equal(Object.keys(STATUS_BERRIES).length, 7);
    assert.equal(Object.keys(STAT_BERRIES).length, 5);
});

for (const item of RECOVERY_BERRIES) {
    check(item + " half HP boundary", () => {
        expect({item, currentHP: 78}, false);
        expect({item, currentHP: 77}, true);
        expect({item, currentHP: 76}, true);
        expect({item, currentHP: 1}, true);
    });
}

const statusCases = [
    ["chestoberry", "slp"],
    ["cheriberry", "par"],
    ["pechaberry", "psn"],
    ["pechaberry", "tox"],
    ["rawstberry", "brn"],
    ["aspearberry", "frz"]
];

for (const [item, status] of statusCases) {
    check(item + " matching " + status, () => {
        expect({item, status}, true);
        expect({item, status: ""}, false);
    });
}

check("nonmatching status", () => {
    expect({
        item: "cheriberry",
        status: "brn"
    }, false);
});

check("Persim confusion", () => {
    expect({
        item: "persimberry",
        confused: true
    }, true);

    expect({
        item: "persimberry",
        status: "brn",
        confused: false
    }, false);
});

check("Lum major statuses", () => {
    for (const status of [
        "brn", "psn", "tox", "par", "slp", "frz"
    ]) {
        expect({
            item: "lumberry",
            status
        }, true);
    }
});

check("Lum confusion and healthy state", () => {
    expect({
        item: "lumberry",
        confused: true
    }, true);

    expect({
        item: "lumberry"
    }, false);
});

check("Lum immediate status boundary", () => {
    expect({
        item: "lumberry",
        status: "brn",
        boundary: "after_set_status"
    }, true);
});

check("Lum immediate boundary without status", () => {
    expect({
        item: "lumberry",
        confused: true,
        boundary: "after_set_status"
    }, false);
});

check("other berries use different boundary", () => {
    for (const item of SUPPORTED_BERRIES) {
        if (item === "lumberry") continue;

        expect({
            item,
            boundary: "after_set_status"
        }, false);
    }
});

const pinchBerries = [
    ...Object.keys(STAT_BERRIES),
    "lansatberry",
    "starfberry"
];

for (const item of pinchBerries) {
    check(item + " quarter HP boundary", () => {
        expect({item, currentHP: 39}, false);
        expect({item, currentHP: 38}, true);
        expect({item, currentHP: 37}, true);
        expect({item, currentHP: 1}, true);
    });

    check(item + " Gluttony boundary", () => {
        const common = {
            item,
            ability: "Gluttony",
            gluttonyActive: true
        };

        expect({...common, currentHP: 78}, false);
        expect({...common, currentHP: 77}, true);
        expect({...common, currentHP: 76}, true);
    });
}

check("Gluttony inactive", () => {
    expect({
        item: "liechiberry",
        ability: "Gluttony",
        gluttonyActive: false,
        currentHP: 50
    }, false);
});

check("Gluttony suppressed", () => {
    expect({
        item: "liechiberry",
        ability: "Gluttony",
        abilitySuppressed: true,
        gluttonyActive: true,
        currentHP: 50
    }, false);
});

check("Gluttony unknown state", () => {
    expectHeld({
        item: "liechiberry",
        ability: "Gluttony",
        gluttonyActive: undefined
    }, "unknown_gluttony_activation_state");
});

check("Klutz suppression", () => {
    expect({ability: "Klutz"}, false);
});

check("suppressed Klutz", () => {
    expect({
        ability: "Klutz",
        abilitySuppressed: true
    }, true);
});

check("Embargo suppression", () => {
    expect({embargo: true}, false);
});

check("external item suppression", () => {
    expect({itemSuppressed: true}, false);
});

check("unknown suppression states", () => {
    for (const key of [
        "embargo",
        "itemSuppressed",
        "abilitySuppressed"
    ]) {
        expectHeld({
            [key]: undefined
        }, "unknown_suppression_state");
    }
});

check("fainted target", () => {
    for (const item of SUPPORTED_BERRIES) {
        expect({item, currentHP: 0}, false);
    }
});

check("empty item", () => {
    expect({item: ""}, false);
});

check("ordinary nonberry item", () => {
    expect({item: "Leftovers"}, false);
});

check("unknown item", () => {
    expectHeld({
        item: undefined
    }, "unknown_item");
});

check("invalid item identifier", () => {
    expectHeld({
        item: "???"
    }, "invalid_item");
});

check("later generation item", () => {
    expectHeld({
        item: "Rocky Helmet"
    }, "unknown_or_non_gen4_item");
});

check("unknown ability", () => {
    expectHeld({
        ability: "not-an-ability"
    }, "unknown_or_non_gen4_ability");
});

check("later generation ability", () => {
    expectHeld({
        ability: "Unnerve"
    }, "unknown_or_non_gen4_ability");
});

check("unknown status", () => {
    expectHeld({
        item: "lumberry",
        status: undefined
    }, "unknown_status");
});

check("unknown confusion", () => {
    expectHeld({
        item: "persimberry",
        confused: undefined
    }, "unknown_confusion_state");
});

check("invalid HP", () => {
    for (const overrides of [
        {currentHP: -1},
        {currentHP: 155},
        {currentHP: 1.5},
        {maxHP: 0},
        {maxHP: 715}
    ]) {
        expectHeld(overrides, "invalid_hp");
    }
});

check("unknown boundary", () => {
    expectHeld({
        boundary: "residual_damage"
    }, "unknown_trigger_boundary");
});

check("unsupported input field", () => {
    expectHeld({
        unknownField: true
    }, "unsupported_input_field");
});

check("special trigger berries held", () => {
    for (const item of SPECIAL_TRIGGER_BERRIES) {
        expectHeld({
            item
        }, "special_trigger_unsupported");
    }
});

check("resistance berry held", () => {
    expectHeld({
        item: "Occa Berry"
    }, "berry_effect_unsupported");
});

check("stat mapping", () => {
    for (const [item, targetStat] of
        Object.entries(STAT_BERRIES)) {
        const result = expect({
            item,
            currentHP: 30
        }, true);

        assert.equal(result.category, "stat_boost");
        assert.equal(result.targetStat, targetStat);
    }
});

check("Lansat category", () => {
    const result = expect({
        item: "lansatberry",
        currentHP: 30
    }, true);

    assert.equal(result.category, "critical_rate");
});

check("Starf category", () => {
    const result = expect({
        item: "starfberry",
        currentHP: 30
    }, true);

    assert.equal(result.category, "random_stat_boost");
});

check("odd and even HP exhaustive boundaries", () => {
    for (let maxHP = 1; maxHP <= 714; maxHP++) {
        for (const [item, denominator, gluttony] of [
            ["sitrusberry", 2, false],
            ["liechiberry", 4, false],
            ["liechiberry", 2, true]
        ]) {
            const threshold = Math.floor(
                maxHP / denominator
            );

            const values = new Set([
                0,
                1,
                threshold - 1,
                threshold,
                threshold + 1,
                maxHP
            ]);

            for (const currentHP of values) {
                if (
                    currentHP < 0 ||
                    currentHP > maxHP
                ) {
                    continue;
                }

                expect({
                    item,
                    maxHP,
                    currentHP,
                    ability: gluttony
                        ? "Gluttony"
                        : "Torrent",
                    gluttonyActive: gluttony
                },
                    currentHP > 0 &&
                    currentHP <= threshold
                );

                boundaryChecks++;
            }
        }
    }
});

check("deterministic immutable evaluation", () => {
    for (let i = 0; i < 300; i++) {
        const input = fixture({
            item: SUPPORTED_BERRIES[
                i % SUPPORTED_BERRIES.length
            ],
            currentHP: (i % 154) + 1
        });

        const before = structuredClone(input);

        const first = evaluateBerryEligibility(input);
        const second = evaluateBerryEligibility(input);

        assert.deepEqual(first, second);
        assert.deepEqual(input, before);
    }
});

console.log("\n=== ELIGIBILITY TEST TOTALS ===");
console.log("Core tests passed: " + passed);
console.log("Supported berries: " + SUPPORTED_BERRIES.length);
console.log("HP boundary checks: " + boundaryChecks);
console.log("Deterministic checks: 300/300 PASS");
console.log("Input mutation: NONE");
console.log("Effect application: NONE");
console.log("BERRY_ELIGIBILITY_TEST: PASS");
