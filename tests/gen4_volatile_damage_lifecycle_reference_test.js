"use strict";

const assert = require("node:assert/strict");
const {Battle, Teams} = require("pokemon-showdown");

const {
    reconcileVolatileDamageAfterSwitch,
    reconcileVolatileDamageAfterFaint
} = require("../src/gen4_volatile_damage_lifecycle");

const {
    reconcileNightmareAfterStatusChange,
    createVolatileDamageResidualEvents,
    resolveVolatileDamageResidualEvent
} = require("../src/gen4_residual_volatile_damage_event");

const EVENTS = createVolatileDamageResidualEvents();

const SCENARIOS = [
    {name: "nightmare_target_switch", effect: "nightmare", action: "target_switch"},
    {name: "curse_target_switch", effect: "curse", action: "target_switch"},
    {name: "nightmare_source_switch", effect: "nightmare", action: "source_switch"},
    {name: "curse_source_switch", effect: "curse", action: "source_switch"},
    {name: "curse_baton_pass", effect: "curse", action: "baton"},
    {name: "nightmare_sleep_talk_baton", effect: "nightmare", action: "sleep_talk_baton"},
    {name: "nightmare_direct_cure", effect: "nightmare", action: "direct_cure"},
    {name: "nightmare_lum_cure", effect: "nightmare", action: "lum"},
    {name: "nightmare_chesto_cure", effect: "nightmare", action: "chesto"},
    {name: "nightmare_natural_wake", effect: "nightmare", action: "wake"},
    {name: "nightmare_target_faint", effect: "nightmare", action: "target_faint"},
    {name: "curse_target_faint", effect: "curse", action: "target_faint"},
    {name: "nightmare_source_faint", effect: "nightmare", action: "source_faint"},
    {name: "curse_source_faint", effect: "curse", action: "source_faint"},
    {name: "nightmare_reapplication", effect: "nightmare", action: "reapply"},
    {name: "curse_reapplication", effect: "curse", action: "reapply"}
];

function set(species, ability, moves) {
    return {
        species,
        ability,
        moves,
        level: 50,
        nature: "Hardy",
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

function sourceTeam(effect) {
    return Teams.pack([
        set(
            "Gengar",
            "Levitate",
            [
                effect === "nightmare"
                    ? "Nightmare"
                    : "Curse",
                "Splash"
            ]
        ),
        set("Pikachu", "Static", ["Splash"])
    ]);
}

function targetTeam() {
    return Teams.pack([
        set(
            "Blastoise",
            "Torrent",
            [
                "Splash",
                "Baton Pass",
                "Sleep Talk"
            ]
        ),
        set("Raichu", "Static", ["Splash"])
    ]);
}

function snapshot(pokemon, ids) {
    const volatiles = {};

    for (const effect of ["nightmare", "curse"]) {
        if (pokemon.volatiles[effect]) {
            volatiles[effect] = {active: true};
        }
    }

    return {
        memberId: ids.get(pokemon),
        species: pokemon.species.name,
        currentHP: pokemon.hp,
        maxHP: pokemon.maxhp,
        baseMaxHP: pokemon.baseMaxhp,
        ability: pokemon.ability,
        abilitySuppressed: pokemon.ignoringAbility(),
        active: pokemon.isActive,
        fainted: pokemon.hp === 0,
        status: pokemon.status,
        volatiles,
        config: {
            curHP: pokemon.hp,
            ability: pokemon.ability,
            status: pokemon.status
        }
    };
}

function capture(battle, ids) {
    return {
        own: snapshot(battle.p1.active[0], ids),
        enemy: snapshot(battle.p2.active[0], ids),
        field: {}
    };
}

function effectState(pokemon) {
    return {
        nightmare:
            pokemon.volatiles?.nightmare?.active === true,
        curse:
            pokemon.volatiles?.curse?.active === true
    };
}

function evaluated(result) {
    assert.equal(
        result.status,
        "evaluated",
        JSON.stringify(result)
    );

    assert.equal(result.outcomes.length, 1);
    assert.equal(result.outcomes[0].probability, 1);

    return result.outcomes[0].state;
}

function compareEffects(predicted, actual) {
    for (const side of ["own", "enemy"]) {
        assert.equal(
            predicted[side].memberId,
            actual[side].memberId
        );

        assert.deepEqual(
            effectState(predicted[side]),
            effectState(actual[side])
        );
    }
}

function stripEffects(pokemon) {
    delete pokemon.volatiles.nightmare;
    delete pokemon.volatiles.curse;
}

function prepareTransition(before, actual, side) {
    const input = structuredClone(actual);

    stripEffects(input[side]);

    return input;
}

function carryPreviousEffects(before, actual, side) {
    const input = structuredClone(actual);

    stripEffects(input[side]);

    for (const effect of ["nightmare", "curse"]) {
        if (before[side].volatiles[effect]) {
            input[side].volatiles[effect] =
                structuredClone(
                    before[side].volatiles[effect]
                );
        }
    }

    return input;
}

function eventFor(effect, side) {
    return EVENTS.find(
        event => event.id ===
            effect + "_residual_" + side
    );
}

function runScenario(scenario, sourceSide, seed) {
    const targetSide = sourceSide === "own"
        ? "enemy"
        : "own";

    const battle = new Battle({
        formatid: "gen4customgame",
        seed: [
            seed + 1,
            SCENARIOS.indexOf(scenario) + 1,
            sourceSide === "own" ? 17 : 29,
            4
        ],
        send() {}
    });

    try {
        battle.setPlayer("p1", {
            name: "Own",
            team: sourceSide === "own"
                ? sourceTeam(scenario.effect)
                : targetTeam()
        });

        battle.setPlayer("p2", {
            name: "Enemy",
            team: sourceSide === "enemy"
                ? sourceTeam(scenario.effect)
                : targetTeam()
        });

        if (battle.requestState === "teampreview") {
            battle.makeChoices("team 12", "team 12");
        }

        const sourcePlayer = sourceSide === "own"
            ? battle.p1
            : battle.p2;

        const targetPlayer = targetSide === "own"
            ? battle.p1
            : battle.p2;

        const ids = new Map();

        for (const [side, player] of [
            ["own", battle.p1],
            ["enemy", battle.p2]
        ]) {
            player.pokemon.forEach((pokemon, index) => {
                ids.set(
                    pokemon,
                    side + "-" + (index + 1)
                );
            });
        }

        const originalSource = sourcePlayer.active[0];
        const originalTarget = targetPlayer.active[0];

        function choose(sourceChoice, targetChoice) {
            if (sourceSide === "own") {
                battle.makeChoices(
                    sourceChoice,
                    targetChoice
                );
            } else {
                battle.makeChoices(
                    targetChoice,
                    sourceChoice
                );
            }
        }

        if (scenario.effect === "nightmare") {
            const time = scenario.action === "wake"
                ? 2
                : 5;

            originalTarget.status = "slp";

            originalTarget.statusState = {
                id: "slp",
                target: originalTarget,
                time,
                startTime: time
            };
        }

        // Apply the effect through the actual move.
        // No Nightmare/Curse volatile is injected.

        choose("move 1", "move 1");

        assert.equal(
            Boolean(
                originalTarget.volatiles[scenario.effect]
            ),
            true,
            "Initial effect application failed"
        );

        let before = capture(battle, ids);

        let comparisons = 0;
        let hpComparisons = 0;
        let switched = false;
        let batonExecuted = false;

        const action = scenario.action;

        if (
            action === "target_switch" ||
            action === "source_switch"
        ) {
            const switchingSide =
                action === "target_switch"
                    ? targetSide
                    : sourceSide;

            if (action === "target_switch") {
                choose("move 2", "switch 2");
            } else {
                choose("switch 2", "move 1");
            }

            const actual = capture(battle, ids);

            assert.notEqual(
                before[switchingSide].memberId,
                actual[switchingSide].memberId
            );

            const predicted = evaluated(
                reconcileVolatileDamageAfterSwitch({
                    before,
                    after: prepareTransition(
                        before,
                        actual,
                        switchingSide
                    ),
                    side: switchingSide,
                    switchKind: "voluntary",
                    switchConfirmed: true,
                    volatileTransfer: false
                })
            );

            compareEffects(predicted, actual);

            if (action === "source_switch") {
                assert.equal(
                    effectState(actual[targetSide])[
                        scenario.effect
                    ],
                    true
                );
            } else {
                assert.equal(
                    Boolean(
                        originalTarget.volatiles[
                            scenario.effect
                        ]
                    ),
                    false
                );
            }

            switched = true;
            comparisons++;
        }

        else if (
            action === "baton" ||
            action === "sleep_talk_baton"
        ) {
            const logStart = battle.log.length;

            choose(
                "move 2",
                action === "baton"
                    ? "move 2"
                    : "move 3"
            );

            const turnLog = battle.log.slice(logStart);

            batonExecuted = turnLog.some(line =>
                line.startsWith("|move|") &&
                line.includes("|Baton Pass|")
            );

            if (
                battle.requestState === "switch" &&
                targetPlayer.active[0].switchFlag
            ) {
                choose("", "switch 2");
            }

            const actual = capture(battle, ids);

            switched =
                before[targetSide].memberId !==
                actual[targetSide].memberId;

            if (switched) {
                assert.equal(batonExecuted, true);

                const predicted = evaluated(
                    reconcileVolatileDamageAfterSwitch({
                        before,
                        after: prepareTransition(
                            before,
                            actual,
                            targetSide
                        ),
                        side: targetSide,
                        switchKind: "baton_pass",
                        switchConfirmed: true,
                        volatileTransfer: true
                    })
                );

                compareEffects(predicted, actual);

                assert.equal(
                    effectState(actual[targetSide]).nightmare,
                    false
                );

                assert.equal(
                    effectState(actual[targetSide]).curse,
                    scenario.effect === "curse"
                );

                comparisons++;
            } else {
                assert.equal(
                    action,
                    "sleep_talk_baton"
                );

                assert.equal(batonExecuted, false);

                const predicted = evaluated(
                    resolveVolatileDamageResidualEvent({
                        state: before,
                        event: eventFor(
                            scenario.effect,
                            targetSide
                        )
                    })
                );

                assert.equal(
                    predicted[targetSide].currentHP,
                    actual[targetSide].currentHP
                );

                compareEffects(predicted, actual);

                comparisons++;
                hpComparisons++;
            }
        }

        else if (
            ["direct_cure", "lum", "chesto", "wake"]
                .includes(action)
        ) {
            if (action === "direct_cure") {
                assert.equal(
                    originalTarget.cureStatus(),
                    true
                );
            } else if (
                action === "lum" ||
                action === "chesto"
            ) {
                originalTarget.setItem(
                    action === "lum"
                        ? "lumberry"
                        : "chestoberry"
                );

                battle.runEvent(
                    "Update",
                    originalTarget
                );
            } else {
                choose("move 2", "move 1");
            }

            const actual = capture(battle, ids);

            assert.equal(
                actual[targetSide].status,
                ""
            );

            const predicted = evaluated(
                reconcileNightmareAfterStatusChange({
                    before,
                    after: carryPreviousEffects(
                        before,
                        actual,
                        targetSide
                    ),
                    side: targetSide,
                    transitionConfirmed: true
                })
            );

            compareEffects(predicted, actual);

            assert.equal(
                effectState(actual[targetSide]).nightmare,
                false
            );

            assert.equal(
                actual[targetSide].currentHP,
                before[targetSide].currentHP
            );

            comparisons++;
            hpComparisons++;
        }

        else if (
            action === "target_faint" ||
            action === "source_faint"
        ) {
            const faintSide = action === "target_faint"
                ? targetSide
                : sourceSide;

            const pokemon = action === "target_faint"
                ? originalTarget
                : originalSource;

            if (action === "target_faint") {
                // Controlled HP boundary; the effect
                // itself was applied by a real move.

                pokemon.hp = 1;

                before = capture(battle, ids);

                const predictedDamage = evaluated(
                    resolveVolatileDamageResidualEvent({
                        state: before,
                        event: eventFor(
                            scenario.effect,
                            targetSide
                        )
                    })
                );

                choose("move 2", "move 1");

                assert.equal(
                    predictedDamage[targetSide].currentHP,
                    pokemon.hp
                );

                hpComparisons++;
            } else {
                // Controlled faint event, not an
                // assertion of natural attack execution.

                pokemon.faint();
                battle.faintMessages();
            }

            const actual = capture(battle, ids);

            assert.equal(actual[faintSide].currentHP, 0);
            assert.equal(actual[faintSide].fainted, true);

            const predicted = evaluated(
                reconcileVolatileDamageAfterFaint({
                    before,
                    after: carryPreviousEffects(
                        before,
                        actual,
                        faintSide
                    ),
                    side: faintSide,
                    faintConfirmed: true
                })
            );

            compareEffects(predicted, actual);

            if (action === "source_faint") {
                assert.equal(
                    effectState(actual[targetSide])[
                        scenario.effect
                    ],
                    true
                );
            }

            comparisons++;
        }

        else if (action === "reapply") {
            const predicted = evaluated(
                resolveVolatileDamageResidualEvent({
                    state: before,
                    event: eventFor(
                        scenario.effect,
                        targetSide
                    )
                })
            );

            choose("move 1", "move 1");

            const actual = capture(battle, ids);

            assert.equal(
                actual[sourceSide].currentHP,
                before[sourceSide].currentHP
            );

            assert.equal(
                predicted[targetSide].currentHP,
                actual[targetSide].currentHP
            );

            compareEffects(predicted, actual);

            comparisons++;
            hpComparisons++;
        }

        return {
            scenario: scenario.name,
            sourceSide,
            seed,
            comparisons,
            hpComparisons,
            switched,
            batonExecuted
        };
    } finally {
        battle.destroy();
    }
}

const results = [];
const failures = [];

for (const scenario of SCENARIOS) {
    for (const sourceSide of ["own", "enemy"]) {
        for (let seed = 0; seed < 16; seed++) {
            try {
                results.push(
                    runScenario(
                        scenario,
                        sourceSide,
                        seed
                    )
                );
            } catch (error) {
                failures.push({
                    scenario: scenario.name,
                    sourceSide,
                    seed,
                    error: error.message
                });
            }
        }
    }
}

const expected = SCENARIOS.length * 2 * 16;

const groups = SCENARIOS.map(scenario => {
    const rows = results.filter(
        row => row.scenario === scenario.name
    );

    return {
        scenario: scenario.name,
        passed: rows.length,
        expected: 32,
        comparisons: rows.reduce(
            (sum, row) => sum + row.comparisons,
            0
        ),
        hpComparisons: rows.reduce(
            (sum, row) => sum + row.hpComparisons,
            0
        ),
        switched: rows.filter(
            row => row.switched
        ).length,
        batonExecuted: rows.filter(
            row => row.batonExecuted
        ).length
    };
});

const nightmareBaton = groups.find(
    row => row.scenario ===
        "nightmare_sleep_talk_baton"
);

const curseBaton = groups.find(
    row => row.scenario === "curse_baton_pass"
);

const coveragePassed =
    nightmareBaton.switched > 0 &&
    curseBaton.switched === 32 &&
    groups.every(row =>
        row.passed === 32 &&
        row.comparisons === 32
    );

console.log(JSON.stringify({
    expected,
    completed: results.length,
    comparisons: results.reduce(
        (sum, row) => sum + row.comparisons,
        0
    ),
    hpComparisons: results.reduce(
        (sum, row) => sum + row.hpComparisons,
        0
    ),
    nightmareBaton: nightmareBaton.switched,
    curseBaton: curseBaton.switched,
    coveragePassed,
    groups,
    failures,
    passed:
        results.length === expected &&
        failures.length === 0 &&
        coveragePassed
}));
