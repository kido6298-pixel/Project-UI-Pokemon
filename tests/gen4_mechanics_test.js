"use strict";

const assert = require("node:assert/strict");

const runtime = require(
    "../pokemon_knowledge/probes/gen4_runtime_probe"
);

const interaction = require(
    "../pokemon_knowledge/probes/gen4_interaction_probe"
);

const records = [...runtime, ...interaction];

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

function get(group, name) {
    const matches = group.filter(x => x.name === name);

    assert.equal(matches.length, 1, name);
    assert.equal(matches[0].status, "OBSERVED");

    return matches[0];
}

function roundHalfDown(value) {
    return Math.ceil(value - 0.5);
}

test("Runtime probe count", () => {
    assert.equal(runtime.length, 11);
});

test("Interaction probe count", () => {
    assert.equal(interaction.length, 36);
});

test("All observations available", () => {
    assert.equal(records.length, 47);

    for (const record of records) {
        assert.equal(record.status, "OBSERVED", record.name);
    }
});

// Sandstorm: Rock type, not species-specific.
for (const species of [
    "Tyranitar", "Golem", "Aerodactyl",
    "Garchomp", "Blastoise", "Clefable"
]) {
    test("Sandstorm: " + species, () => {
        const r = get(runtime, "sandstorm:" + species);

        const expectedSpD = r.types.includes("Rock")
            ? Math.floor(r.spdBefore * 1.5)
            : r.spdBefore;

        const immune =
            r.types.some(type =>
                ["Rock", "Ground", "Steel"].includes(type)
            ) ||
            r.actualAbility === "magicguard" ||
            r.actualAbility === "sandveil";

        const expectedDamage = immune
            ? 0
            : Math.max(1, Math.floor(r.maxHP / 16));

        assert.equal(r.spdAfter, expectedSpD);
        assert.equal(r.hpLoss, expectedDamage);
    });
}

for (const name of [
    "sandstorm:Metagross:Swift Swim",
    "sandstorm:Golem:Cloud Nine",
    "sandstorm:Blastoise:Cloud Nine",
    "sandstorm:Cacturne:Swift Swim"
]) {
    test(name, () => {
        const r = get(interaction, name);

        assert.equal(r.hpLoss, 0);
        assert.equal(r.spdAfter, r.spdBefore);

        assert.equal(
            r.effectiveWeather,
            name.includes("Cloud Nine") ? "" : "sandstorm"
        );
    });
}

// Paralysis and rounding.
for (const ability of [
    "Guts", "Quick Feet", "Magic Guard"
]) {
    test("Paralysis: " + ability, () => {
        const r = get(runtime, "paralysis:" + ability);

        const multiplier =
            ability === "Quick Feet" ? 1.5 : 0.25;

        assert.equal(r.statusCondition, "par");

        assert.equal(
            r.speedAfter,
            roundHalfDown(r.speedBefore * multiplier)
        );
    });
}

const rounding = get(interaction, "paralysis:rounding");

for (let speed = 70; speed <= 85; speed++) {
    test("Paralysis rounding: " + speed, () => {
        const r = rounding.values.find(
            x => x.base === speed
        );

        assert.ok(r);

        assert.equal(
            r.modified,
            roundHalfDown(speed / 4)
        );
    });
}

// Leech Seed baseline.
for (const name of [
    "leechseed:noitem",
    "leechseed:Big Root"
]) {
    test(name, () => {
        const r = get(runtime, name);

        const damage = Math.floor(r.enemyMaxHP / 8);

        const recovery = r.item === "bigroot"
            ? Math.floor(damage * 1.3)
            : damage;

        assert.equal(r.damage, damage);
        assert.equal(r.recovered, recovery);
        assert.equal(r.leechSeedActive, true);
    });
}

// Leech Seed interactions and HP boundaries.
for (const name of [
    "normal",
    "low_hp",
    "bigroot_low_hp",
    "liquidooze",
    "liquidooze_bigroot",
    "magicguard",
    "rounding"
]) {
    test("Leech Seed interaction: " + name, () => {
        const r = get(interaction, "leechseed:" + name);

        const damage = r.ability === "magicguard"
            ? 0
            : Math.min(
                r.enemyBefore,
                Math.floor(r.enemyMaxHP / 8)
            );

        let recovery = r.item === "bigroot"
            ? Math.floor(damage * 1.3)
            : damage;

        if (r.ability === "liquidooze") {
            recovery = -recovery;
        }

        assert.equal(r.applied, true);
        assert.equal(r.enemyDamage, damage);
        assert.equal(r.ownHPChange, recovery);
        assert.equal(
            r.enemyFainted,
            r.enemyBefore === damage
        );
    });
}

// Partial trapping.
for (const item of ["noitem", "Grip Claw"]) {
    for (let seed = 1; seed <= 12; seed++) {
        const name = "whirlpool:" + item + ":" + seed;

        test(name, () => {
            const r = get(interaction, name);

            if (item === "Grip Claw") {
                assert.equal(r.damageTicks, 5);
            } else {
                assert.ok(
                    r.damageTicks >= 2 &&
                    r.damageTicks <= 5
                );
            }

            assert.equal(
                r.initialDuration,
                r.damageTicks + 1
            );

            assert.equal(
                r.turns.length,
                r.initialDuration
            );

            const expectedDamage = Math.floor(
                r.maxHP / 16
            );

            for (const turn of r.turns.slice(0, -1)) {
                assert.equal(turn.damage, expectedDamage);
                assert.equal(turn.active, true);
            }

            const last = r.turns.at(-1);

            assert.equal(last.damage, 0);
            assert.equal(last.active, false);
            assert.equal(last.remainingDuration, null);
        });
    }
}

console.log("\n=== GEN4 MECHANICS TEST SUMMARY ===");
console.log("Passed:", passed);
console.log("Failed:", failed);
console.log("Total:", passed + failed);

console.log(
    "Validation scope: Showdown runtime regression"
);

console.log(
    "Independent cartridge validation: NOT COMPLETED"
);

if (failed > 0) {
    process.exitCode = 1;
}