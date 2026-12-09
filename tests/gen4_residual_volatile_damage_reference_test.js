"use strict";

const assert = require("node:assert/strict");
const {Battle, Teams} = require("pokemon-showdown");

const {
    createVolatileDamageResidualEvents,
    resolveVolatileDamageResidualEvent
} = require("../src/gen4_residual_volatile_damage_event");

const events = createVolatileDamageResidualEvents();

function team(ability) {
    return Teams.pack([
        {
            species: "Blastoise",
            ability,
            moves: ["Splash"],
            nature: "Hardy",
            level: 50
        },
        {
            species: "Pikachu",
            ability: "Static",
            moves: ["Splash"],
            nature: "Hardy",
            level: 50
        }
    ]);
}

function snapshot(pokemon, effect) {
    return {
        species: pokemon.species.name,
        currentHP: pokemon.hp,
        maxHP: pokemon.maxhp,
        baseMaxHP: pokemon.baseMaxhp,
        ability: pokemon.ability,
        abilitySuppressed: pokemon.ignoringAbility(),
        status: pokemon.status,
        active: pokemon.isActive,
        fainted: pokemon.fainted,
        volatiles: pokemon.volatiles[effect]
            ? {[effect]: {active: true}}
            : {}
    };
}

let completed = 0;
let magicGuard = 0;
let suppressed = 0;
let lethal = 0;
let awakeNightmare = 0;

for (const effect of ["nightmare", "curse"]) {
    for (const side of ["own", "enemy"]) {
        for (const mode of [
            "normal",
            "magic_guard",
            "suppressed_magic_guard"
        ]) {
            for (const hpMode of [
                "full",
                "quarter",
                "one",
                "above_quarter"
            ]) {
                for (const sleeping of [false, true]) {
                    for (let seed = 1; seed <= 4; seed++) {
                        const ability = mode === "normal"
                            ? "Torrent"
                            : "Magic Guard";

                        const battle = new Battle({
                            formatid: "gen4customgame",
                            seed: [seed, 2, 3, 4],
                            send() {}
                        });

                        try {
                            battle.setPlayer("p1", {
                                name: "Own",
                                team: team(
                                    side === "own"
                                        ? ability
                                        : "Torrent"
                                )
                            });

                            battle.setPlayer("p2", {
                                name: "Enemy",
                                team: team(
                                    side === "enemy"
                                        ? ability
                                        : "Torrent"
                                )
                            });

                            if (
                                battle.requestState ===
                                "teampreview"
                            ) {
                                battle.makeChoices(
                                    "team 12",
                                    "team 12"
                                );
                            }

                            const own = battle.p1.active[0];
                            const enemy = battle.p2.active[0];

                            const target = side === "own"
                                ? own
                                : enemy;

                            const source = side === "own"
                                ? enemy
                                : own;

                            const quarter = Math.max(
                                1,
                                Math.floor(
                                    target.baseMaxhp / 4
                                )
                            );

                            target.hp = {
                                full: target.maxhp,
                                quarter,
                                one: 1,
                                above_quarter: quarter + 1
                            }[hpMode];

                            if (sleeping) {
                                target.status = "slp";

                                target.statusState = {
                                    id: "slp",
                                    target,
                                    time: 4,
                                    startTime: 4
                                };
                            }

                            if (
                                mode ===
                                "suppressed_magic_guard"
                            ) {
                                target.volatiles.gastroacid = {
                                    id: "gastroacid",
                                    target
                                };

                                assert.equal(
                                    target.ignoringAbility(),
                                    true
                                );
                            }

                            // Direct callback fixture.
                            // Not a natural move application.

                            target.volatiles[effect] = {
                                id: effect,
                                target,
                                source
                            };

                            const state = {
                                own: snapshot(own, effect),
                                enemy: snapshot(enemy, effect),
                                field: {}
                            };

                            const original =
                                structuredClone(state);

                            const event = events.find(
                                e => e.id ===
                                    effect +
                                    "_residual_" +
                                    side
                            );

                            const result =
                                resolveVolatileDamageResidualEvent({
                                    event,
                                    state
                                });

                            assert.equal(
                                result.status,
                                "evaluated"
                            );

                            assert.deepEqual(
                                state,
                                original
                            );

                            battle.singleEvent(
                                "Residual",
                                battle.dex.conditions.get(
                                    effect
                                ),
                                target.volatiles[effect],
                                target
                            );

                            const actual =
                                result.outcomes[0].state;

                            assert.equal(
                                actual.own.currentHP,
                                own.hp
                            );

                            assert.equal(
                                actual.enemy.currentHP,
                                enemy.hp
                            );

                            assert.equal(
                                actual[side].fainted,
                                target.hp === 0
                            );

                            completed++;

                            if (mode === "magic_guard") {
                                magicGuard++;
                            }

                            if (
                                mode ===
                                "suppressed_magic_guard"
                            ) {
                                suppressed++;
                            }

                            if (target.hp === 0) {
                                lethal++;
                            }

                            if (
                                effect === "nightmare" &&
                                !sleeping
                            ) {
                                awakeNightmare++;
                            }
                        } finally {
                            battle.destroy();
                        }
                    }
                }
            }
        }
    }
}

assert.equal(completed, 384);

console.log(JSON.stringify({
    completed,
    magicGuard,
    suppressed,
    lethal,
    awakeNightmare,
    passed: true
}));
