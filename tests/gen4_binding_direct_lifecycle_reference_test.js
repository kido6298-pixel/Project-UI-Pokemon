"use strict";

const assert = require("node:assert/strict");

const {
    Battle,
    Teams
} = require("pokemon-showdown");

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
            hp: 0, atk: 0, def: 0,
            spa: 0, spd: 0, spe: 0
        },
        ivs: {
            hp: 31, atk: 31, def: 31,
            spa: 31, spd: 31, spe: 31
        }
    };
}

function createBattle(seed, name) {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed,
        send() {}
    });

    try {
        const ownBench =
            name === "target_switch_with_shed_shell";

        const enemyBench =
            name === "source_switch_and_reentry";

        const ownTeam = [
            setFor({
                item: ownBench ? "Shed Shell" : ""
            })
        ];

        const enemyTeam = [setFor()];

        if (ownBench) {
            ownTeam.push(setFor({
                species: "Pikachu",
                ability: "Static"
            }));
        }

        if (enemyBench) {
            enemyTeam.push(setFor({
                species: "Pikachu",
                ability: "Static"
            }));
        }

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
                ownBench ? "team 12" : "team 1",
                enemyBench ? "team 12" : "team 1"
            );
        }

        const target = battle.p1.active[0];
        const source = battle.p2.active[0];

        assert.ok(target);
        assert.ok(source);

        target.hp = 100;
        source.hp = 100;

        return { battle, target, source };
    } catch (error) {
        battle.destroy();
        throw error;
    }
}

function bindingSnapshot(pokemon, originalSource) {
    const effect = pokemon.volatiles.partiallytrapped;

    if (!effect) {
        return null;
    }

    return {
        duration: effect.duration,
        sourceEffect: effect.sourceEffect?.id ?? null,
        originalSource: effect.source === originalSource,
        sourceActive: effect.source?.isActive ?? null,
        sourceActiveTurns:
            effect.source?.activeTurns ?? null,
        boundDivisor: effect.boundDivisor ?? null
    };
}

const scenarios = [
    "same_move_reapplication",
    "different_move_reapplication",
    "source_switch_and_reentry",
    "target_switch_with_shed_shell"
];

const observations = [];
const errors = [];

for (const [index, name] of scenarios.entries()) {
    for (let trial = 0; trial < 16; trial++) {
        let context;

        const seed = [
            1600 + index,
            2600 + trial,
            3600,
            4600
        ];

        try {
            context = createBattle(seed, name);

            const {
                battle,
                target,
                source
            } = context;

            assert.ok(target.addVolatile(
                "partiallytrapped",
                source,
                battle.dex.moves.get("wrap")
            ));

            const initial = bindingSnapshot(
                target,
                source
            );

            assert.ok(initial);

            const observation = {
                name,
                trial,
                initial
            };

            battle.makeChoices(
                "move 1",
                "move 1"
            );

            observation.afterFirstTurn =
                bindingSnapshot(target, source);

            observation.hpAfterFirstTurn =
                target.hp;

            assert.ok(observation.afterFirstTurn);

            if (
                name === "same_move_reapplication" ||
                name === "different_move_reapplication"
            ) {
                const move =
                    name === "same_move_reapplication"
                        ? "wrap"
                        : "firespin";

                observation.reapplicationAccepted =
                    Boolean(target.addVolatile(
                        "partiallytrapped",
                        source,
                        battle.dex.moves.get(move)
                    ));

                observation.afterReapplication =
                    bindingSnapshot(target, source);

                battle.makeChoices(
                    "move 1",
                    "move 1"
                );

                observation.afterNextTurn =
                    bindingSnapshot(target, source);

                observation.hpAfterNextTurn =
                    target.hp;

            } else if (
                name === "source_switch_and_reentry"
            ) {
                battle.makeChoices(
                    "move 1",
                    "switch 2"
                );

                observation.sourceSwitched =
                    battle.p2.active[0] !== source;

                observation.afterSourceSwitch =
                    bindingSnapshot(target, source);

                observation.hpAfterSourceSwitch =
                    target.hp;

                battle.makeChoices(
                    "move 1",
                    "switch 2"
                );

                observation.sourceReturned =
                    battle.p2.active[0] === source;

                observation.afterSourceReturn =
                    bindingSnapshot(target, source);

                observation.hpAfterSourceReturn =
                    target.hp;

                assert.equal(
                    observation.sourceSwitched,
                    true
                );

                assert.equal(
                    observation.sourceReturned,
                    true
                );

            } else {
                battle.makeChoices(
                    "switch 2",
                    "move 1"
                );

                observation.targetSwitched =
                    battle.p1.active[0] !== target;

                observation.oldTargetBinding =
                    bindingSnapshot(target, source);

                observation.newTargetBinding =
                    bindingSnapshot(
                        battle.p1.active[0],
                        source
                    );

                assert.equal(
                    observation.targetSwitched,
                    true
                );
            }

            observations.push(observation);

            console.log(
                "LIFECYCLE_RESULT " +
                JSON.stringify(observation)
            );

        } catch (error) {
            errors.push({
                name,
                trial,
                message: error.message,
                stack: error.stack,
                log: context?.battle.log.slice(-20)
            });

        } finally {
            context?.battle.destroy();
        }
    }
}

console.log("\n=== LIFECYCLE GROUP SUMMARY ===");

for (const name of scenarios) {
    const group = observations.filter(
        entry => entry.name === name
    );

    console.log(
        "GROUP_RESULT " +
        JSON.stringify({
            name,
            observations: group.length
        })
    );

    assert.equal(group.length, 16);

    assert.deepEqual(
        group.map(entry => entry.trial),
        Array.from({length: 16}, (_, i) => i)
    );
}

console.log("\n=== FAILURE DETAILS ===");

for (const error of errors) {
    console.log(
        "FAILURE_DETAIL " +
        JSON.stringify(error)
    );
}

console.log(
    "Lifecycle observations: " +
    observations.length
);

console.log(
    "Lifecycle errors: " +
    errors.length
);

assert.equal(errors.length, 0);
assert.equal(observations.length, 64);

console.log("DIRECT LIFECYCLE REFERENCE: PASS");
