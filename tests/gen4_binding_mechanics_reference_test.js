"use strict";

const assert = require("node:assert/strict");

const {
    Battle,
    Teams
} = require("pokemon-showdown");

const {
    BINDING_MOVES,
    createBindingResidualEvents,
    resolveBindingResidualEvent
} = require("../src/gen4_residual_binding_event");

const {
    getBindingDurationDistribution,
    initializeBinding,
    evaluateBindingSwitchRestriction
} = require("../src/gen4_binding_state");

const totals = {
    battles: 0,
    matched: 0,
    mismatched: 0,
    held: 0,
    errors: 0,
    comparisons: 0
};

const groups = {};
const distributions = {};
const failures = [];

function groupFor(name) {
    groups[name] ??= {
        battles: 0,
        matched: 0,
        mismatched: 0,
        held: 0,
        errors: 0,
        comparisons: 0
    };

    return groups[name];
}

function setFor(options = {}) {
    return {
        name: options.species || "Blastoise",
        species: options.species || "Blastoise",
        ability: options.ability || "Torrent",
        item: options.item || "",
        moves: ["Splash"],
        nature: "Hardy",
        level: 50,
        evs: {
            hp: 0,
            atk: 0,
            def: 0,
            spa: 0,
            spd: 0,
            spe: 0
        },
        ivs: {
            hp: 31,
            atk: 31,
            def: 31,
            spa: 31,
            spd: 31,
            spe: 31
        }
    };
}

function createBattle(seed, options) {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed,
        send() {}
    });

    try {
        const ownTeam = [
            setFor({
                ability: options.targetAbility,
                item: options.targetItem
            })
        ];

        if (options.ownBench) {
            ownTeam.push(setFor({
                species: "Pikachu",
                ability: "Static"
            }));
        }

        const enemyTeam = [
            setFor({
                ability: options.sourceAbility,
                item: options.sourceItem
            })
        ];

        battle.setPlayer("p1", {
            name: "Target",
            team: Teams.pack(ownTeam)
        });

        battle.setPlayer("p2", {
            name: "Source",
            team: Teams.pack(enemyTeam)
        });

        if (battle.requestState === "teampreview") {
            battle.makeChoices(
                options.ownBench ? "team 12" : "team 1",
                "team 1"
            );
        }

        const target = battle.p1.active[0];
        const source = battle.p2.active[0];

        assert.ok(target);
        assert.ok(source);

        target.hp = options.targetHP ?? 100;

        if (options.sourceEmbargo) {
            assert.ok(source.addVolatile(
                "embargo",
                target,
                battle.dex.moves.get("embargo")
            ));
        }

        if (options.targetEmbargo) {
            assert.ok(target.addVolatile(
                "embargo",
                source,
                battle.dex.moves.get("embargo")
            ));
        }

        return {
            battle,
            target,
            source
        };
    } catch (error) {
        battle.destroy();
        throw error;
    }
}

function toMember(pokemon, memberId) {
    return {
        species: pokemon.species.name,
        memberId,
        currentHP: pokemon.hp,
        maxHP: pokemon.maxhp,
        baseMaxHP: pokemon.baseMaxhp,
        ability: pokemon.ability,
        item: pokemon.item,
        active: pokemon.isActive,
        activeTurns: pokemon.activeTurns,
        fainted: pokemon.fainted,
        config: {
            curHP: pokemon.hp,
            ability: pokemon.ability,
            item: pokemon.item
        },
        volatiles: pokemon.volatiles.embargo
            ? {
                embargo: {
                    active: true
                }
            }
            : {}
    };
}

function toState(context) {
    return {
        own: toMember(context.target, "own-1"),
        enemy: toMember(context.source, "enemy-1"),
        field: {}
    };
}

function addBinding(context, move) {
    const { battle, target, source } = context;

    assert.ok(target.addVolatile(
        "partiallytrapped",
        source,
        battle.dex.moves.get(move)
    ));

    const effect = target.volatiles.partiallytrapped;

    assert.ok(effect);
    assert.equal(effect.source, source);
    assert.ok(Number.isInteger(effect.duration));

    return effect.duration;
}

function selectInitialBranch(context, state, move) {
    const duration = addBinding(context, move);

    const predicted = initializeBinding({
        state,
        sourceSide: "enemy",
        move,
        applicationConfirmed: true
    });

    if (predicted.status !== "evaluated") {
        return {
            held: true,
            reason: predicted.reason
        };
    }

    assert.equal(predicted.probabilitySum, 1);

    const branch = predicted.outcomes.find(
        entry => entry.duration === duration
    );

    if (!branch) {
        return {
            mismatch: true,
            reason: "reference_duration_not_supported",
            duration,
            predicted: predicted.outcomes.map(entry => ({
                duration: entry.duration,
                probability: entry.probability
            }))
        };
    }

    return {
        state: branch.state,
        duration
    };
}

function normalizeBinding(pokemon) {
    if (pokemon.hp === 0) {
        return null;
    }

    const effect = pokemon.volatiles.partiallytrapped;

    return effect
        ? effect.duration
        : null;
}

function referenceSnapshot(context) {
    return {
        ownHP: context.target.hp,
        enemyHP: context.source.hp,
        duration: normalizeBinding(context.target)
    };
}

function predictedSnapshot(state) {
    return {
        ownHP: state.own.currentHP,
        enemyHP: state.enemy.currentHP,
        duration: state.own.currentHP === 0
            ? null
            : state.own.volatiles
                ?.partiallytrapped?.duration ?? null
    };
}

function compareStep(context, state, group) {
    // Splash has no HP effect. The source's
    // active-turn counter is supplied from the
    // observed turn context, not inferred from HP.
    state.enemy.activeTurns =
        context.source.activeTurns + 1;

    const predicted = resolveBindingResidualEvent({
        event: createBindingResidualEvents([
            "own",
            "enemy"
        ])[0],
        state
    });

    if (predicted.status !== "evaluated") {
        return {
            held: true,
            reason: predicted.reason
        };
    }

    const next = predicted.outcomes[0].state;

    const start = context.battle.log.length;

    context.battle.makeChoices(
        "move 1",
        "move 1"
    );

    const actual = referenceSnapshot(context);
    const expected = predictedSnapshot(next);

    totals.comparisons++;
    group.comparisons++;

    if (
        actual.ownHP !== expected.ownHP ||
        actual.enemyHP !== expected.enemyHP ||
        actual.duration !== expected.duration
    ) {
        return {
            mismatch: true,
            reason: "residual_state_mismatch",
            expected,
            actual,
            log: context.battle.log.slice(start)
        };
    }

    return {
        state: next,
        ended: context.battle.ended
    };
}

function runCase(name, seed, options, callback) {
    const group = groupFor(name);

    totals.battles++;
    group.battles++;

    let context;

    try {
        context = createBattle(seed, options);

        const result = callback(context, group);

        if (result?.held) {
            totals.held++;
            group.held++;

            failures.push({
                name,
                seed,
                options,
                ...result
            });
        } else if (result?.mismatch) {
            totals.mismatched++;
            group.mismatched++;

            failures.push({
                name,
                seed,
                options,
                ...result
            });
        } else {
            totals.matched++;
            group.matched++;
        }
    } catch (error) {
        totals.errors++;
        group.errors++;

        failures.push({
            name,
            seed,
            options,
            reason: "runtime_error",
            message: error.message,
            stack: error.stack,
            log: context?.battle.log.slice(-25)
        });
    } finally {
        context?.battle.destroy();
    }
}

console.log("\n=== BASIC DAMAGE COMPARISON ===");

for (const move of BINDING_MOVES) {
    for (const hp of [1, 5, 9, 10, 50, 100, 154]) {
        for (let trial = 0; trial < 8; trial++) {
            runCase(
                "damage_" + move,
                [1000, 2000 + trial, 3000 + hp, 4000],
                {
                    targetHP: hp
                },
                (context, group) => {
                    const state = toState(context);

                    const initial = selectInitialBranch(
                        context,
                        state,
                        move
                    );

                    if (initial.held || initial.mismatch) {
                        return initial;
                    }

                    return compareStep(
                        context,
                        initial.state,
                        group
                    );
                }
            );
        }
    }
}

console.log("\n=== DURATION COMPARISON ===");

const durationScenarios = [
    {
        name: "normal"
    },
    {
        name: "grip_claw",
        sourceItem: "Grip Claw"
    },
    {
        name: "grip_claw_klutz",
        sourceItem: "Grip Claw",
        sourceAbility: "Klutz"
    },
    {
        name: "grip_claw_embargo",
        sourceItem: "Grip Claw",
        sourceEmbargo: true
    },
    {
        name: "target_grip_claw",
        targetItem: "Grip Claw"
    },
    {
        name: "target_magic_guard",
        targetAbility: "Magic Guard"
    }
];

for (const scenario of durationScenarios) {
    distributions[scenario.name] = {};

    for (let trial = 0; trial < 128; trial++) {
        runCase(
            "duration_" + scenario.name,
            [1100, 2100 + trial, 3100, 4100 + trial],
            scenario,
            (context, group) => {
                const initialState = toState(context);

                const distribution =
                    getBindingDurationDistribution(
                        initialState.enemy
                    );

                if (distribution.status !== "evaluated") {
                    return {
                        held: true,
                        reason: distribution.reason
                    };
                }

                assert.equal(
                    distribution.probabilitySum,
                    1
                );

                const initial = selectInitialBranch(
                    context,
                    initialState,
                    "wrap"
                );

                if (initial.held || initial.mismatch) {
                    return initial;
                }

                let state = initial.state;
                let damageTurns = 0;
                let steps = 0;

                while (
                    state.own.volatiles.partiallytrapped &&
                    !context.battle.ended
                ) {
                    if (++steps > 6) {
                        return {
                            mismatch: true,
                            reason: "duration_budget_exceeded"
                        };
                    }

                    const previousHP = state.own.currentHP;

                    const result = compareStep(
                        context,
                        state,
                        group
                    );

                    if (result.held || result.mismatch) {
                        return result;
                    }

                    state = result.state;

                    if (state.own.currentHP < previousHP) {
                        damageTurns++;
                    }
                }

                const key =
                    initial.duration + ":" + damageTurns;

                const entries =
                    distributions[scenario.name];

                entries[key] = (entries[key] || 0) + 1;

                return {};
            }
        );
    }
}

console.log("\n=== SWITCH ACTION COMPARISON ===");

const switchScenarios = [
    {
        name: "normal",
        expectedBlocked: true
    },
    {
        name: "shed_shell",
        targetItem: "Shed Shell",
        expectedBlocked: false
    },
    {
        name: "shed_shell_klutz",
        targetItem: "Shed Shell",
        targetAbility: "Klutz",
        expectedBlocked: true
    },
    {
        name: "shed_shell_embargo",
        targetItem: "Shed Shell",
        targetEmbargo: true,
        expectedBlocked: true
    },
    {
        name: "magic_guard",
        targetAbility: "Magic Guard",
        expectedBlocked: true
    },
    {
        name: "target_grip_claw",
        targetItem: "Grip Claw",
        expectedBlocked: true
    },
    {
        name: "source_grip_claw",
        sourceItem: "Grip Claw",
        expectedBlocked: true
    },
    {
        name: "unbound",
        unbound: true,
        expectedBlocked: false
    }
];

for (const scenario of switchScenarios) {
    for (let trial = 0; trial < 8; trial++) {
        runCase(
            "switch_" + scenario.name,
            [1300, 2300 + trial, 3300, 4300],
            {
                ...scenario,
                ownBench: true
            },
            (context, group) => {
                let state = toState(context);

                if (!scenario.unbound) {
                    const initial = selectInitialBranch(
                        context,
                        state,
                        "wrap"
                    );

                    if (initial.held || initial.mismatch) {
                        return initial;
                    }

                    state = initial.state;
                }

                // Advance one complete turn so the
                // simulator rebuilds its move request
                // and trapping flags.
                const advanced = compareStep(
                    context,
                    state,
                    group
                );

                if (advanced.held || advanced.mismatch) {
                    return advanced;
                }

                state = advanced.state;

                const predicted =
                    evaluateBindingSwitchRestriction({
                        state,
                        side: "own"
                    });

                if (predicted.status !== "evaluated") {
                    return {
                        held: true,
                        reason: predicted.reason
                    };
                }

                assert.equal(
                    predicted.overallSwitchLegality,
                    null
                );

                const side = context.battle.p1;

                assert.equal(
                    context.battle.requestState,
                    "move"
                );

                const accepted = side.choose("switch 2");

                const actualBlocked = !accepted;

                totals.comparisons++;
                group.comparisons++;

                if (
                    actualBlocked !==
                        predicted.blockedByBinding ||
                    actualBlocked !==
                        scenario.expectedBlocked
                ) {
                    return {
                        mismatch: true,
                        reason: "switch_action_mismatch",
                        predicted:
                            predicted.blockedByBinding,
                        actual: actualBlocked,
                        expected:
                            scenario.expectedBlocked,
                        trapped: context.target.trapped,
                        choiceError: side.choice?.error,
                        log: context.battle.log.slice(-20)
                    };
                }

                if (accepted) {
                    assert.ok(
                        context.battle.p2.choose("move 1")
                    );

                    context.battle.commitChoices();

                    if (
                        context.battle.p1.active[0] ===
                        context.target
                    ) {
                        return {
                            mismatch: true,
                            reason:
                                "accepted_switch_not_executed"
                        };
                    }
                }

                return {};
            }
        );
    }
}

console.log("\n=== GROUP RESULTS ===");

for (const [name, result] of Object.entries(groups)) {
    console.log(
        "GROUP_RESULT " +
        JSON.stringify({ name, ...result })
    );
}

console.log("\n=== DURATION DISTRIBUTIONS ===");

for (
    const [name, distribution]
    of Object.entries(distributions)
) {
    console.log(
        "DURATION_DISTRIBUTION " +
        JSON.stringify({ name, distribution })
    );
}

console.log("\n=== FAILURE DETAILS ===");

for (const failure of failures.slice(0, 40)) {
    console.log(
        "FAILURE_DETAIL " +
        JSON.stringify(failure)
    );
}

console.log(
    "Failure details omitted: " +
    Math.max(0, failures.length - 40)
);

console.log("\n=== BINDING COMPARISON SUMMARY ===");

console.log("Total battles: " + totals.battles);
console.log("Matched battles: " + totals.matched);
console.log("Mismatched battles: " + totals.mismatched);
console.log("Held battles: " + totals.held);
console.log("Runtime errors: " + totals.errors);
console.log("State comparisons: " + totals.comparisons);

assert.equal(totals.battles, 1168);

assert.equal(
    totals.matched +
    totals.mismatched +
    totals.held +
    totals.errors,
    totals.battles
);

assert.equal(totals.errors, 0);
assert.equal(totals.held, 0);
assert.equal(totals.mismatched, 0);
assert.equal(totals.matched, 1168);

console.log("BINDING REFERENCE COMPARISON: PASS");
