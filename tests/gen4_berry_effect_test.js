"use strict";

const assert = require("node:assert/strict");
const {Dex} = require("pokemon-showdown");

const {
    RECOVERY_BERRIES
} = require("../src/gen4_berry_eligibility");

const {
    FLAVOR_MINUS_STATS,
    calculateRecoveryBerryEffect
} = require("../src/gen4_berry_effect");

const dex = Dex.mod("gen4");

let passed = 0;
let natureChecks = 0;
let hpChecks = 0;

function fixture(overrides = {}) {
    return {
        currentHP: 77,
        maxHP: 154,
        baseMaxHP: 154,
        item: "sitrusberry",
        ability: "Torrent",
        abilitySuppressed: false,
        itemSuppressed: false,
        embargo: false,
        gluttonyActive: false,
        status: "",
        confused: false,
        boundary: "update",
        nature: "Hardy",
        externalConsumptionBlocked: false,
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

    const result = calculateRecoveryBerryEffect(input);

    assert.deepEqual(input, before);

    assert.equal(result.diagnosticOnly, true);
    assert.equal(result.effectApplied, false);
    assert.equal(result.itemConsumed, false);
    assert.equal(result.confusionApplied, false);
    assert.equal(result.confusionResolved, false);
    assert.equal(result.executionAuthorized, false);
    assert.equal(result.formalEvidenceAuthorized, false);
    assert.equal(result.productionSelectionAuthorized, false);
    assert.equal(result.turnOutcomeCalculated, false);
    assert.equal(result.battleResultCalculated, false);

    return result;
}

function expectRecovery(overrides, amount, afterHP, confusion) {
    const result = evaluate(overrides);

    assert.equal(result.status, "evaluated");
    assert.equal(result.eligible, true);
    assert.equal(result.requestedHealing, amount);
    assert.equal(result.afterHP, afterHP);
    assert.equal(
        result.actualHealing,
        afterHP - result.beforeHP
    );
    assert.equal(result.confusionRequested, confusion);
    assert.equal(result.itemConsumptionRequired, true);

    return result;
}

function expectNoRecovery(overrides) {
    const result = evaluate(overrides);

    assert.equal(result.status, "evaluated");
    assert.equal(result.requestedHealing, 0);
    assert.equal(result.actualHealing, 0);
    assert.equal(result.beforeHP, result.afterHP);
    assert.equal(result.confusionRequested, false);
    assert.equal(result.itemConsumptionRequired, false);
}

function expectHeld(overrides, reason) {
    const result = evaluate(overrides);

    assert.equal(result.status, "held");
    assert.equal(result.reason, reason);
    assert.equal(result.itemConsumptionRequired, null);
}

check("Oran fixed recovery", () => {
    expectRecovery({
        item: "oranberry"
    }, 10, 87, false);
});

check("Sitrus quarter recovery", () => {
    expectRecovery({}, 38, 115, false);
});

for (const item of Object.keys(FLAVOR_MINUS_STATS)) {
    check(item + " eighth recovery", () => {
        expectRecovery({
            item
        }, 19, 96, false);
    });
}

const dislikedNatures = {
    figyberry: "Modest",
    wikiberry: "Adamant",
    magoberry: "Brave",
    aguavberry: "Naughty",
    iapapaberry: "Lonely"
};

for (const [item, nature] of Object.entries(dislikedNatures)) {
    check(item + " disliked flavor", () => {
        expectRecovery({
            item,
            nature
        }, 19, 96, true);
    });
}

check("Oran ignores nature", () => {
    expectRecovery({
        item: "oranberry",
        nature: undefined
    }, 10, 87, false);
});

check("Sitrus ignores nature", () => {
    expectRecovery({
        nature: undefined
    }, 38, 115, false);
});

check("odd maximum HP", () => {
    expectRecovery({
        currentHP: 76,
        maxHP: 153,
        baseMaxHP: 153
    }, 38, 114, false);
});

check("base HP separated from current maximum", () => {
    expectRecovery({
        currentHP: 60,
        maxHP: 120,
        baseMaxHP: 160
    }, 40, 100, false);
});

check("recovery capped at maximum HP", () => {
    expectRecovery({
        item: "oranberry",
        currentHP: 2,
        maxHP: 4,
        baseMaxHP: 4
    }, 10, 4, false);
});

check("minimum one HP recovery", () => {
    expectRecovery({
        currentHP: 1,
        maxHP: 2,
        baseMaxHP: 2
    }, 1, 2, false);

    expectRecovery({
        item: "figyberry",
        currentHP: 1,
        maxHP: 2,
        baseMaxHP: 2
    }, 1, 2, false);
});

check("above activation threshold", () => {
    for (const item of RECOVERY_BERRIES) {
        expectNoRecovery({
            item,
            currentHP: 78
        });
    }
});

check("fainted target cannot recover", () => {
    for (const item of RECOVERY_BERRIES) {
        expectNoRecovery({
            item,
            currentHP: 0
        });
    }
});

check("Klutz suppression", () => {
    expectNoRecovery({
        ability: "Klutz"
    });
});

check("Embargo suppression", () => {
    expectNoRecovery({
        embargo: true
    });
});

check("external item suppression", () => {
    expectNoRecovery({
        itemSuppressed: true
    });
});

check("external consumption blocked", () => {
    expectNoRecovery({
        externalConsumptionBlocked: true
    });
});

check("unknown external consumption state", () => {
    expectHeld({
        externalConsumptionBlocked: undefined
    }, "unknown_external_consumption_state");
});

check("unknown suppression state", () => {
    expectHeld({
        embargo: undefined
    }, "eligibility_held");
});

check("different event boundary", () => {
    expectNoRecovery({
        boundary: "after_set_status"
    });
});

check("invalid base HP", () => {
    for (const baseMaxHP of [
        undefined, null, 0, -1, 715, 1.5
    ]) {
        expectHeld({
            baseMaxHP
        }, "invalid_base_max_hp");
    }
});

check("unknown flavor nature", () => {
    for (const nature of [
        undefined, null, "", "unknown"
    ]) {
        expectHeld({
            item: "figyberry",
            nature
        }, "unknown_nature");
    }
});

check("unsupported berry category", () => {
    expectHeld({
        item: "lumberry",
        status: "brn"
    }, "unsupported_recovery_berry");
});

check("unsupported input field", () => {
    expectHeld({
        unknownField: true
    }, "unsupported_input_field");
});

check("all 25 natures and five flavor berries", () => {
    const natures = dex.natures.all().filter(
        nature => nature.exists
    );

    assert.equal(natures.length, 25);

    for (const nature of natures) {
        for (const [item, minus] of
            Object.entries(FLAVOR_MINUS_STATS)) {
            expectRecovery({
                item,
                nature: nature.name
            }, 19, 96, nature.minus === minus);

            natureChecks++;
        }
    }

    assert.equal(natureChecks, 125);
});

check("all HP recovery boundaries 2 through 714", () => {
    for (let maxHP = 2; maxHP <= 714; maxHP++) {
        const currentHP = Math.floor(maxHP / 2);

        for (const item of RECOVERY_BERRIES) {
            const amount =
                item === "oranberry"
                    ? 10
                    : Math.max(
                        1,
                        Math.floor(
                            maxHP /
                            (item === "sitrusberry" ? 4 : 8)
                        )
                    );

            expectRecovery({
                item,
                currentHP,
                maxHP,
                baseMaxHP: maxHP
            },
                amount,
                Math.min(maxHP, currentHP + amount),
                false
            );

            hpChecks++;
        }
    }

    assert.equal(hpChecks, 4991);
});

check("deterministic immutable calculation", () => {
    for (let i = 0; i < 300; i++) {
        const input = fixture({
            item: RECOVERY_BERRIES[
                i % RECOVERY_BERRIES.length
            ],
            currentHP: (i % 77) + 1
        });

        const before = structuredClone(input);

        assert.deepEqual(
            calculateRecoveryBerryEffect(input),
            calculateRecoveryBerryEffect(input)
        );

        assert.deepEqual(input, before);
    }
});

console.log("\n=== RECOVERY BERRY TEST TOTALS ===");
console.log("Core tests passed: " + passed);
console.log("Recovery berries: " + RECOVERY_BERRIES.length);
console.log("Nature checks: " + natureChecks);
console.log("HP recovery checks: " + hpChecks);
console.log("Deterministic checks: 300/300 PASS");
console.log("Input mutation: NONE");
console.log("Actual item consumption: NONE");
console.log("Actual confusion application: NONE");
console.log("RECOVERY_BERRY_EFFECT_TEST: PASS");
