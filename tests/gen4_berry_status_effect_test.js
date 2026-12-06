"use strict";

const assert = require("node:assert/strict");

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

const cureMap = {
    chestoberry: ["slp"],
    cheriberry: ["par"],
    pechaberry: ["psn", "tox"],
    rawstberry: ["brn"],
    aspearberry: ["frz"],
    persimberry: [],
    lumberry: statuses.filter(Boolean)
};

let passed = 0;
let matrixChecks = 0;
let suppressionChecks = 0;

function fixture(overrides = {}) {
    return {
        currentHP: 100,
        maxHP: 154,
        item: "lumberry",
        ability: "Torrent",
        abilitySuppressed: false,
        itemSuppressed: false,
        embargo: false,
        gluttonyActive: false,
        status: "brn",
        confused: false,
        boundary: "update",
        externalConsumptionBlocked: false,
        ...overrides
    };
}

function check(name, callback) {
    callback();
    passed++;
}

function evaluate(overrides = {}) {
    const input = fixture(overrides);
    const before = structuredClone(input);

    const output = calculateStatusBerryEffect(input);

    assert.deepEqual(input, before);

    for (const key of [
        "effectApplied",
        "itemConsumed",
        "stateMutationApplied",
        "probabilityCalculated",
        "executionAuthorized",
        "formalEvidenceAuthorized",
        "productionSelectionAuthorized",
        "turnOutcomeCalculated",
        "battleResultCalculated"
    ]) {
        assert.equal(output[key], false, key);
    }

    assert.equal(output.diagnosticOnly, true);

    return output;
}

function expectedEffect(input) {
    const major =
        cureMap[input.item].includes(input.status);

    const confusion =
        ["lumberry", "persimberry"].includes(
            input.item
        ) && input.confused;

    const validBoundary =
        input.boundary === "update" ||
        (
            input.item === "lumberry" &&
            input.status !== ""
        );

    const suppressed =
        input.currentHP === 0 ||
        input.itemSuppressed ||
        input.embargo ||
        input.externalConsumptionBlocked ||
        (
            input.ability === "Klutz" &&
            !input.abilitySuppressed
        );

    const consumed =
        validBoundary &&
        !suppressed &&
        (major || confusion);

    return {
        consumed,
        major: consumed && major,
        confusion: consumed && confusion
    };
}

function compare(overrides) {
    const input = fixture(overrides);
    const expected = expectedEffect(input);
    const actual = evaluate(overrides);

    assert.equal(actual.status, "evaluated");
    assert.equal(
        actual.itemConsumptionRequired,
        expected.consumed
    );
    assert.equal(
        actual.statusCureRequested,
        expected.major
    );
    assert.equal(
        actual.confusionCureRequested,
        expected.confusion
    );
    assert.equal(
        actual.afterStatus,
        expected.major ? "" : input.status
    );
    assert.equal(
        actual.afterConfused,
        expected.confusion ? false : input.confused
    );
    assert.equal(
        actual.toxicCounterResetRequired,
        expected.major && input.status === "tox"
    );
    assert.equal(
        actual.sleepStateResetRequired,
        expected.major && input.status === "slp"
    );

    return actual;
}

check("complete status and boundary matrix", () => {
    for (const item of berries) {
        for (const status of statuses) {
            for (const confused of [false, true]) {
                for (const boundary of [
                    "update",
                    "after_set_status"
                ]) {
                    compare({
                        item,
                        status,
                        confused,
                        boundary
                    });

                    matrixChecks++;
                }
            }
        }
    }

    assert.equal(matrixChecks, 196);
});

check("suppression and consumption matrix", () => {
    const modes = [
        {ability: "Klutz"},
        {
            ability: "Klutz",
            abilitySuppressed: true
        },
        {embargo: true},
        {itemSuppressed: true},
        {externalConsumptionBlocked: true},
        {currentHP: 0}
    ];

    for (const item of berries) {
        for (const status of statuses) {
            for (const confused of [false, true]) {
                for (const boundary of [
                    "update",
                    "after_set_status"
                ]) {
                    for (const mode of modes) {
                        compare({
                            item,
                            status,
                            confused,
                            boundary,
                            ...mode
                        });

                        suppressionChecks++;
                    }
                }
            }
        }
    }

    assert.equal(suppressionChecks, 1176);
});

check("Lum cures toxic and confusion together", () => {
    compare({
        status: "tox",
        confused: true
    });
});

check("Lum cures sleep and confusion together", () => {
    compare({
        status: "slp",
        confused: true
    });
});

check("Lum immediate status boundary", () => {
    compare({
        status: "par",
        confused: true,
        boundary: "after_set_status"
    });
});

check("Persim preserves toxic status", () => {
    compare({
        item: "persimberry",
        status: "tox",
        confused: true
    });
});

check("Persim preserves sleep state", () => {
    compare({
        item: "persimberry",
        status: "slp",
        confused: true
    });
});

check("Pecha resets toxic counter only", () => {
    compare({
        item: "pechaberry",
        status: "tox",
        confused: true
    });
});

check("Chesto resets sleep state only", () => {
    compare({
        item: "chestoberry",
        status: "slp",
        confused: true
    });
});

check("non-Lum berries wait for Update", () => {
    for (const item of berries.filter(
        berry => berry !== "lumberry"
    )) {
        compare({
            item,
            boundary: "after_set_status"
        });
    }
});

check("recovery independent of HP threshold", () => {
    for (const currentHP of [
        1, 38, 77, 78, 153, 154
    ]) {
        compare({currentHP});
    }
});

check("unknown status held", () => {
    for (const status of [
        undefined, null, "unknown", "fnt", "!"
    ]) {
        const output = evaluate({status});

        assert.equal(output.status, "held");
        assert.equal(
            output.reason,
            "unknown_major_status"
        );
    }
});

check("unknown confusion held", () => {
    for (const confused of [
        undefined, null, "unknown", 0, 1
    ]) {
        const output = evaluate({confused});

        assert.equal(output.status, "held");
        assert.equal(
            output.reason,
            "unknown_confusion_state"
        );
    }
});

check("unknown external consumption held", () => {
    const output = evaluate({
        externalConsumptionBlocked: undefined
    });

    assert.equal(output.status, "held");
    assert.equal(
        output.reason,
        "unknown_external_consumption_state"
    );
});

check("unknown suppression held", () => {
    const output = evaluate({
        embargo: undefined
    });

    assert.equal(output.status, "held");
    assert.equal(output.reason, "eligibility_held");
});

check("unsupported berry held", () => {
    const output = evaluate({
        item: "sitrusberry"
    });

    assert.equal(output.status, "held");
    assert.equal(
        output.reason,
        "unsupported_status_berry"
    );
});

check("unsupported input field held", () => {
    const output = evaluate({
        unknownField: true
    });

    assert.equal(output.status, "held");
    assert.equal(
        output.reason,
        "unsupported_input_field"
    );
});

check("invalid input held", () => {
    for (const input of [
        null, undefined, [], 1, "invalid"
    ]) {
        assert.equal(
            calculateStatusBerryEffect(input).status,
            "held"
        );
    }
});

check("deterministic immutable calculation", () => {
    for (let i = 0; i < 300; i++) {
        const input = fixture({
            item: berries[i % berries.length],
            status: statuses[
                Math.floor(i / 7) % statuses.length
            ],
            confused: i % 2 === 0,
            boundary: i % 3 === 0
                ? "after_set_status"
                : "update"
        });

        const before = structuredClone(input);

        assert.deepEqual(
            calculateStatusBerryEffect(input),
            calculateStatusBerryEffect(input)
        );

        assert.deepEqual(input, before);
    }
});

console.log("Core tests passed: " + passed);
console.log("Status berries: " + berries.length);
console.log("Status combinations: " + matrixChecks);
console.log("Suppression combinations: " + suppressionChecks);
console.log("Deterministic checks: 300/300 PASS");
console.log("STATUS_BERRY_EFFECT_TEST: PASS");
