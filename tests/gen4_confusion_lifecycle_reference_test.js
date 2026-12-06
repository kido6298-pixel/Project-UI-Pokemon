"use strict";

const assert = require("node:assert/strict");
const {Battle, Teams, Dex} = require("pokemon-showdown");

const {
    evaluateConfusionApplication,
    evaluateConfusionBeforeMove,
    evaluateConfusionUpdate,
    evaluateConfusionSwitchOut
} = require("../src/gen4_confusion_lifecycle");

const dex = Dex.mod("gen4");
const condition = dex.conditions.get("confusion");

const totals = {
    battles: 0,
    comparisons: 0,
    matched: 0,
    mismatched: 0,
    errors: 0,
    unexpectedHeld: 0,
    probabilityBranches: 0,
    applicationChecks: 0,
    reapplicationChecks: 0,
    beforeMoveChecks: 0,
    updateChecks: 0,
    switchChecks: 0,
    berryApplicationChecks: 0
};

const categories = {};
const failures = new Map();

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
            hp: 31, atk: 31, def: 31,
            spa: 31, spd: 31, spe: 31
        }
    };
}

function withBattle(index, trial, options, callback) {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed: [
            1000 + index,
            2000 + trial,
            3000 + index * 3,
            4000 + trial * 7
        ],
        send() {}
    });

    totals.battles++;

    try {
        battle.setPlayer("p1", {
            name: "Own",
            team: Teams.pack([
                setFor("Own", options),
                setFor("Reserve")
            ])
        });

        battle.setPlayer("p2", {
            name: "Enemy",
            team: Teams.pack([
                setFor("Enemy")
            ])
        });

        if (battle.requestState === "teampreview") {
            battle.makeChoices("team 12", "team 1");
        }

        battle.makeChoices("move 1", "move 1");

        callback(
            battle,
            battle.p1.active[0],
            battle.p2.active[0]
        );
    } finally {
        battle.destroy();
    }
}

function snapshot(target) {
    const confusion = target.volatiles.confusion;

    return {
        currentHP: target.hp,
        ability: target.ability,
        abilitySuppressed: target.ignoringAbility(),
        confused: Boolean(confusion),
        confusionState: confusion
            ? {time: confusion.time}
            : null
    };
}

function apply(target, source = target) {
    return target.addVolatile(
        "confusion",
        source,
        dex.moves.get("confuseray")
    );
}

function suppress(target, enemy) {
    assert.equal(
        target.addVolatile(
            "gastroacid",
            enemy,
            dex.moves.get("gastroacid")
        ),
        true
    );

    assert.equal(target.ignoringAbility(), true);
}

function safeguard(target) {
    assert.equal(
        target.side.addSideCondition(
            "safeguard",
            target,
            dex.moves.get("safeguard")
        ),
        true
    );
}

function predict(fn, input) {
    const original = structuredClone(input);
    const output = fn(input);

    assert.deepEqual(input, original);

    if (output.status !== "evaluated") {
        totals.unexpectedHeld++;
        throw new Error(
            "Unexpected hold: " + output.reason
        );
    }

    assert.equal(output.diagnosticOnly, true);
    assert.equal(output.executionAuthorized, false);
    assert.equal(output.formalEvidenceAuthorized, false);
    assert.equal(output.productionSelectionAuthorized, false);
    assert.equal(output.selfDamageCalculated, false);

    assert.ok(
        Math.abs(output.probabilitySum - 1) < 1e-12
    );

    assert.ok(
        output.outcomes.every(
            branch =>
                Number.isFinite(branch.probability) &&
                branch.probability > 0 &&
                branch.probability <= 1
        )
    );

    totals.probabilityBranches += output.outcomes.length;

    return output;
}

function predictApplication(target, origin, protectedSide) {
    return predict(
        evaluateConfusionApplication,
        {
            state: snapshot(target),
            origin,
            applicationBoundaryConfirmed: true,
            safeguard: protectedSide,
            externalApplicationBlocked: false
        }
    );
}

function compare(output, actual, extra = {}) {
    totals.comparisons++;

    const matching = output.outcomes.filter(branch => {
        try {
            assert.deepEqual(branch.state, actual);

            for (const [key, value] of Object.entries(extra)) {
                assert.deepEqual(branch[key], value);
            }

            return true;
        } catch {
            return false;
        }
    });

    if (matching.length !== 1) {
        totals.mismatched++;

        throw new Error(
            "Transition mismatch: " +
            JSON.stringify({
                actual,
                extra,
                predicted: output.outcomes
            })
        );
    }

    totals.matched++;

    return matching[0];
}

function test(category, name, index, trials, options, callback) {
    categories[category] ??= {
        trials: 0,
        passed: 0,
        failed: 0
    };

    for (let trial = 0; trial < trials; trial++) {
        categories[category].trials++;

        try {
            withBattle(
                index,
                trial,
                options,
                callback
            );

            categories[category].passed++;
        } catch (error) {
            totals.errors++;
            categories[category].failed++;

            const key = name + "|" + error.message;

            if (!failures.has(key)) {
                failures.set(key, {
                    category,
                    name,
                    trial,
                    message: error.message
                });
            }
        }
    }
}

// 1. Initial application and reapplication.

test(
    "application",
    "initial_and_reapplication",
    1,
    512,
    {},
    (battle, target) => {
        const prediction = predictApplication(
            target,
            "self",
            false
        );

        assert.equal(prediction.outcomes.length, 4);

        assert.deepEqual(
            prediction.outcomes.map(
                branch => branch.state.confusionState.time
            ),
            [2,3,4,5]
        );

        assert.ok(
            prediction.outcomes.every(
                branch => branch.probability === 0.25
            )
        );

        assert.equal(apply(target), true);

        compare(
            prediction,
            snapshot(target),
            {confusionApplied: true}
        );

        totals.applicationChecks++;

        const repeated = predictApplication(
            target,
            "self",
            false
        );

        assert.equal(apply(target), false);

        compare(
            repeated,
            snapshot(target),
            {confusionApplied: false}
        );

        totals.reapplicationChecks++;
    }
);

// 2. Isolated BeforeMove.
// HP changes from self damage are deliberately excluded.

for (let time = 1; time <= 5; time++) {
    for (const selfHit of [false,true]) {
        test(
            "before_move",
            "counter_" + time + "_" + selfHit,
            10 + time * 2 + Number(selfHit),
            16,
            {},
            (battle, target) => {
                assert.equal(apply(target), true);

                target.volatiles.confusion.time = time;

                const before = snapshot(target);

                const prediction = predict(
                    evaluateConfusionBeforeMove,
                    {
                        state: before,
                        confusionBoundaryReached: true
                    }
                );

                const originalRandomChance =
                    battle.randomChance;

                let result;
                let decisions = 0;

                battle.randomChance = function(n, d) {
                    if (n === 1 && d === 2) {
                        decisions++;
                        return !selfHit;
                    }

                    return originalRandomChance.call(
                        this, n, d
                    );
                };

                try {
                    result = condition.onBeforeMove.call(
                        battle,
                        target
                    );
                } finally {
                    battle.randomChance =
                        originalRandomChance;
                }

                const actual = snapshot(target);
                const blocked = result === false;

                assert.equal(
                    blocked,
                    time > 1 && selfHit
                );

                assert.equal(
                    decisions,
                    time === 1 ? 0 : 1
                );

                if (blocked) {
                    assert.ok(
                        actual.currentHP < before.currentHP
                    );
                } else {
                    assert.equal(
                        actual.currentHP,
                        before.currentHP
                    );
                }

                // The lifecycle module requests damage
                // but does not calculate or apply it.

                actual.currentHP = before.currentHP;

                const branch = compare(
                    prediction,
                    actual,
                    {
                        confusionRemoved: time === 1,
                        confusionSelfHit: blocked,
                        actionBlockedByConfusion: blocked,
                        confusionDamageRequired: blocked
                    }
                );

                assert.equal(
                    branch.confusionDamageBasePower,
                    blocked ? 40 : null
                );

                assert.equal(
                    branch.probability,
                    time === 1 ? 1 : 0.5
                );

                totals.beforeMoveChecks++;
            }
        );
    }
}

// 3. Own Tempo and ability suppression.

test(
    "prevention",
    "own_tempo",
    30,
    16,
    {ability: "Own Tempo"},
    (battle, target) => {
        const prediction = predictApplication(
            target,
            "self",
            false
        );

        assert.ok(!apply(target));

        compare(
            prediction,
            snapshot(target),
            {confusionApplied: false}
        );

        totals.applicationChecks++;
    }
);

test(
    "prevention",
    "suppressed_own_tempo",
    31,
    16,
    {ability: "Own Tempo"},
    (battle, target, enemy) => {
        suppress(target, enemy);

        const prediction = predictApplication(
            target,
            "self",
            false
        );

        assert.equal(apply(target), true);

        compare(
            prediction,
            snapshot(target),
            {confusionApplied: true}
        );

        totals.applicationChecks++;
    }
);

test(
    "update",
    "own_tempo_removal",
    32,
    16,
    {ability: "Own Tempo"},
    (battle, target, enemy) => {
        suppress(target, enemy);

        assert.equal(apply(target), true);

        target.removeVolatile("gastroacid");

        const prediction = predict(
            evaluateConfusionUpdate,
            {
                state: snapshot(target),
                updateBoundaryConfirmed: true
            }
        );

        battle.runEvent("Update", target);

        compare(
            prediction,
            snapshot(target),
            {confusionRemoved: true}
        );

        totals.updateChecks++;
    }
);

// 4. Safeguard.

for (const selfOrigin of [false,true]) {
    test(
        "prevention",
        "safeguard_" + selfOrigin,
        40 + Number(selfOrigin),
        16,
        {},
        (battle, target, enemy) => {
            safeguard(target);

            const prediction = predictApplication(
                target,
                selfOrigin ? "self" : "opponent",
                true
            );

            apply(
                target,
                selfOrigin ? target : enemy
            );

            compare(
                prediction,
                snapshot(target),
                {confusionApplied: selfOrigin}
            );

            totals.applicationChecks++;
        }
    );
}

// 5. Flavor berry confusion application.
// Recovery amount and item consumption remain
// the responsibility of the existing berry modules.

const flavorNatures = {
    figyberry: "Modest",
    wikiberry: "Adamant",
    magoberry: "Brave",
    aguavberry: "Naughty",
    iapapaberry: "Lonely"
};

let berryIndex = 50;

for (const [item, nature] of Object.entries(flavorNatures)) {
    for (const mode of [
        "normal",
        "existing",
        "own_tempo",
        "suppressed_own_tempo",
        "safeguard",
        "substitute"
    ]) {
        const ability = mode.includes("own_tempo")
            ? "Own Tempo"
            : "Torrent";

        test(
            "berry_application",
            item + "_" + mode,
            berryIndex++,
            16,
            {nature, ability},
            (battle, target, enemy) => {
                if (mode === "existing") {
                    assert.equal(apply(target), true);
                    target.volatiles.confusion.time = 3;
                }

                if (mode === "suppressed_own_tempo") {
                    suppress(target, enemy);
                }

                if (mode === "safeguard") {
                    safeguard(target);
                }

                if (mode === "substitute") {
                    assert.equal(
                        target.addVolatile(
                            "substitute",
                            target,
                            dex.moves.get("substitute")
                        ),
                        true
                    );
                }

                target.hp = 30;

                const inputState = snapshot(target);

                inputState.currentHP = Math.min(
                    target.maxhp,
                    target.hp +
                    Math.floor(target.baseMaxhp / 8)
                );

                const prediction = predict(
                    evaluateConfusionApplication,
                    {
                        state: inputState,
                        origin: "self",
                        applicationBoundaryConfirmed: true,
                        safeguard: mode === "safeguard",
                        externalApplicationBlocked: false
                    }
                );

                target.item = item;
                target.itemState = {
                    id: item,
                    target
                };

                battle.runEvent("Update", target);

                assert.equal(target.item, "");

                compare(
                    prediction,
                    snapshot(target),
                    {
                        confusionApplied:
                            mode !== "existing" &&
                            mode !== "own_tempo"
                    }
                );

                totals.berryApplicationChecks++;
            }
        );
    }
}

// 6. Ordinary switch removal.

test(
    "switch",
    "ordinary_switch",
    100,
    32,
    {},
    (battle, target) => {
        assert.equal(apply(target), true);

        const prediction = predict(
            evaluateConfusionSwitchOut,
            {
                state: snapshot(target),
                switchConfirmed: true,
                volatileTransfer: false
            }
        );

        battle.makeChoices(
            "switch 2",
            "move 1"
        );

        assert.notEqual(
            battle.p1.active[0],
            target
        );

        compare(
            prediction,
            snapshot(target),
            {confusionRemoved: true}
        );

        battle.makeChoices(
            "switch 2",
            "move 1"
        );

        assert.equal(
            battle.p1.active[0],
            target
        );

        assert.equal(
            snapshot(target).confused,
            false
        );

        totals.switchChecks++;
    }
);

const accepted =
    totals.battles === 1264 &&
    totals.comparisons === 1776 &&
    totals.matched === 1776 &&
    totals.mismatched === 0 &&
    totals.errors === 0 &&
    totals.unexpectedHeld === 0 &&
    totals.applicationChecks === 576 &&
    totals.reapplicationChecks === 512 &&
    totals.beforeMoveChecks === 160 &&
    totals.updateChecks === 16 &&
    totals.switchChecks === 32 &&
    totals.berryApplicationChecks === 480 &&
    Object.keys(categories).length === 6 &&
    failures.size === 0;

for (const [key, value] of Object.entries(totals)) {
    console.log(key + ": " + value);
}

console.log(
    "Category results: " +
    JSON.stringify(categories)
);

console.log(
    "Unique failure groups: " +
    failures.size
);

for (const failure of failures.values()) {
    console.log(
        "REFERENCE_FAILURE " +
        JSON.stringify(failure)
    );
}

console.log(
    "CONFUSION_EFFECT_REFERENCE: " +
    (accepted ? "PASS" : "HELD")
);

if (!accepted) {
    process.exitCode = 1;
}

assert.equal(accepted, true);
assert.equal(totals.battles, 1264);
assert.equal(totals.comparisons, 1776);
assert.equal(totals.matched, 1776);
assert.equal(totals.mismatched, 0);
assert.equal(totals.errors, 0);
assert.equal(totals.unexpectedHeld, 0);
assert.equal(totals.probabilityBranches, 4496);
assert.equal(totals.applicationChecks, 576);
assert.equal(totals.reapplicationChecks, 512);
assert.equal(totals.beforeMoveChecks, 160);
assert.equal(totals.updateChecks, 16);
assert.equal(totals.switchChecks, 32);
assert.equal(totals.berryApplicationChecks, 480);
assert.equal(failures.size, 0);

const persistentExpectedCategories = {
    application: 512,
    before_move: 160,
    prevention: 64,
    update: 16,
    berry_application: 480,
    switch: 32
};

assert.equal(Object.keys(categories).length, 6);

for (const [name, count] of
    Object.entries(persistentExpectedCategories)) {

    assert.deepEqual(categories[name], {
        trials: count,
        passed: count,
        failed: 0
    });
}
