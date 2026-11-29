"use strict";

const assert = require("node:assert/strict");

const records = require(
    "../pokemon_knowledge/probes/gen4_residual_order_probe"
);

let passed = 0;
let failed = 0;

function test(name, fn) {
    try {
        fn();
        passed++;
        console.log("PASS", name);
    } catch (error) {
        failed++;
        console.error("FAIL", name, error.message);
    }
}

function get(name) {
    const matches = records.filter(
        r => r.name === name
    );

    assert.equal(matches.length, 1);
    assert.equal(matches[0].status, "OBSERVED");

    return matches[0];
}

function ordered(record, fragments) {
    let cursor = -1;

    for (const fragment of fragments) {
        const next = record.events.findIndex(
            (line, index) =>
                index > cursor &&
                line.includes(fragment)
        );

        assert.ok(
            next > cursor,
            "Missing or unordered event: " + fragment
        );

        cursor = next;
    }
}

function absent(record, fragment) {
    assert.ok(
        !record.events.some(
            line => line.includes(fragment)
        ),
        "Unexpected event: " + fragment
    );
}

test("Observation count and availability", () => {
    assert.equal(records.length, 9);

    for (const r of records) {
        assert.equal(r.status, "OBSERVED");
    }
});

const expected = [
    ["combined_residuals", 62, 42, false],
    ["combined_residuals_toxic", 72, 42, false],
    ["ingrain_and_aquaring", 58, 49, false],
    ["weather_before_recovery", 0, 23, true],
    ["leftovers_before_leechseed", 1, 49, false],
    ["leechseed_before_burn", 0, 49, true],
    ["burn_before_binding", 0, 30, true],
    ["toxic_orb_activation", 100, 30, false],
    ["flame_orb_activation", 100, 30, false]
];

for (const [name, ownHP, enemyHP, fainted] of expected) {
    test("Final state: " + name, () => {
        const r = get(name);

        assert.equal(r.maxHP, 154);
        assert.equal(r.ownAfter, ownHP);
        assert.equal(r.enemyAfter, enemyHP);
        assert.equal(r.ownFainted, fainted);
        assert.equal(r.battleEnded, fainted);
    });
}

test("Combined burn residual order", () => {
    ordered(get("combined_residuals"), [
        "[from] Sandstorm",
        "[from] Aqua Ring",
        "[from] item: Leftovers",
        "[from] Leech Seed",
        "[from] brn",
        "[from] move: Whirlpool"
    ]);
});

test("Combined toxic residual order", () => {
    ordered(get("combined_residuals_toxic"), [
        "[from] Sandstorm",
        "[from] Aqua Ring",
        "[from] item: Leftovers",
        "[from] Leech Seed",
        "[from] psn",
        "[from] move: Whirlpool"
    ]);
});

test("Ingrain and Aqua Ring order", () => {
    ordered(get("ingrain_and_aquaring"), [
        "[from] Ingrain",
        "[from] Aqua Ring",
        "[from] item: Leftovers",
        "[from] Leech Seed"
    ]);
});

test("Weather faint prevents later recovery", () => {
    const r = get("weather_before_recovery");

    ordered(r, [
        "p1a: Blastoise|0 fnt|[from] Sandstorm",
        "p2a: Bulbasaur|23/120|[from] Sandstorm",
        "|faint|p1a: Blastoise",
        "|win|Test2"
    ]);

    absent(r, "[from] item: Leftovers");
});

test("Leftovers prevents Leech Seed faint", () => {
    ordered(get("leftovers_before_leechseed"), [
        "[from] item: Leftovers",
        "[from] Leech Seed"
    ]);
});

test("Leech Seed resolves before burn faint", () => {
    ordered(get("leechseed_before_burn"), [
        "[from] Leech Seed",
        "|-heal|p2a: Bulbasaur",
        "[from] brn",
        "|faint|p1a: Blastoise"
    ]);
});

test("Burn faint prevents binding damage", () => {
    const r = get("burn_before_binding");

    ordered(r, [
        "[from] brn",
        "|faint|p1a: Blastoise"
    ]);

    absent(r, "[from] move: Whirlpool");
});

test("Toxic Orb activation without immediate damage", () => {
    const r = get("toxic_orb_activation");

    ordered(r, [
        "|tox|[from] item: Toxic Orb"
    ]);

    absent(r, "|-damage|");
});

test("Flame Orb activation without immediate damage", () => {
    const r = get("flame_orb_activation");

    ordered(r, [
        "|brn|[from] item: Flame Orb"
    ]);

    absent(r, "|-damage|");
});

console.log("\n=== RESIDUAL ORDER TEST SUMMARY ===");
console.log("Passed:", passed);
console.log("Failed:", failed);
console.log("Total:", passed + failed);
console.log("Scope: Showdown runtime regression");
console.log("Independent cartridge validation: NOT COMPLETED");

if (failed) {
    process.exitCode = 1;
}