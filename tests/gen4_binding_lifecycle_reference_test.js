"use strict";

const assert = require("node:assert/strict");

const {
    Battle,
    Teams
} = require("pokemon-showdown");

const {
    reconcileBindingAfterSwitch
} = require("../src/gen4_binding_lifecycle");

const {
    evaluateBindingSwitchRestriction
} = require("../src/gen4_binding_state");

const {
    createBindingResidualEvents,
    resolveBindingResidualEvent
} = require("../src/gen4_residual_binding_event");

const SIDES = ["own", "enemy"];

function opposite(side) {
    return side === "own" ? "enemy" : "own";
}

function id(value) {
    return String(value ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
}

function sideObject(battle, side) {
    return side === "own" ? battle.p1 : battle.p2;
}

function active(battle, side) {
    return sideObject(battle, side).active[0];
}

function setFor(name, species, item = "") {
    return {
        name,
        species,
        ability: species === "Pikachu"
            ? "Static"
            : "Torrent",
        item,
        moves: ["Splash"],
        nature: "Hardy",
        level: 50,
        ivs: {
            hp: 31,
            atk: 31,
            def: 31,
            spa: 31,
            spd: 31,
            spe: 31
        },
        evs: {
            hp: 0,
            atk: 0,
            def: 0,
            spa: 0,
            spd: 0,
            spe: 0
        }
    };
}

function makeBattle(scenario, sourceSide, trial) {
    const battle = new Battle({
        formatid: "gen4customgame",
        seed: [
            1700,
            2700 + trial,
            3700,
            4700 + trial
        ],
        send() {}
    });

    for (const side of SIDES) {
        const targetSide = opposite(sourceSide);

        const shedShell =
            (
                scenario === "target_switch" &&
                side === targetSide
            ) ||
            (
                scenario === "mutual_binding" &&
                side === sourceSide
            );

        const reserveSpecies =
            scenario === "same_species"
                ? "Blastoise"
                : "Pikachu";

        const team = Teams.pack([
            setFor(
                side + "-1",
                "Blastoise",
                shedShell ? "Shed Shell" : ""
            ),
            setFor(
                side + "-2",
                reserveSpecies
            )
        ]);

        battle.setPlayer(
            side === "own" ? "p1" : "p2",
            {
                name: side,
                team
            }
        );
    }

    if (battle.requestState === "teampreview") {
        battle.makeChoices("team 12", "team 12");
    }

    return battle;
}

function memberIdentity(pokemon) {
    return pokemon.name;
}

function snapshotMember(pokemon) {
    const member = {
        memberId: memberIdentity(pokemon),
        species: pokemon.species.name,
        currentHP: pokemon.hp,
        maxHP: pokemon.maxhp,
        baseMaxHP: pokemon.baseMaxhp,
        ability: id(pokemon.ability),
        item: id(pokemon.item),
        status: pokemon.status,
        active: pokemon.isActive,
        activeTurns: pokemon.activeTurns,
        fainted: pokemon.fainted,
        volatiles: {},
        config: {
            curHP: pokemon.hp,
            ability: id(pokemon.ability),
            item: id(pokemon.item)
        }
    };

    const effect = pokemon.volatiles.partiallytrapped;

    if (effect) {
        assert.ok(effect.source);
        assert.ok(effect.sourceEffect);

        member.volatiles.partiallytrapped = {
            active: true,
            move: id(effect.sourceEffect.id),
            sourceSide:
                effect.source.side.id === "p1"
                    ? "own"
                    : "enemy",
            sourceMemberId:
                memberIdentity(effect.source),
            duration: effect.duration,
            boundDivisor: effect.boundDivisor
        };
    }

    return member;
}

function snapshot(battle) {
    return {
        own: snapshotMember(active(battle, "own")),
        enemy: snapshotMember(active(battle, "enemy")),
        field: {}
    };
}

function applyBinding(battle, sourceSide) {
    const source = active(battle, sourceSide);

    const target = active(
        battle,
        opposite(sourceSide)
    );

    assert.ok(target.addVolatile(
        "partiallytrapped",
        source,
        battle.dex.moves.get("wrap")
    ));
}

function bindingActive(state, side) {
    return state[side].volatiles
        ?.partiallytrapped?.active === true;
}

function compareBoard(predicted, actual) {
    for (const side of SIDES) {
        for (const key of [
            "memberId",
            "species",
            "currentHP",
            "maxHP",
            "item",
            "status",
            "fainted"
        ]) {
            assert.equal(
                predicted[side][key],
                actual[side][key],
                side + "." + key
            );
        }

        assert.equal(
            bindingActive(predicted, side),
            bindingActive(actual, side),
            side + ".bindingActive"
        );
    }
}

function predictedIncoming(pokemon) {
    const member = snapshotMember(pokemon);

    member.active = true;
    member.activeTurns = 0;

    return member;
}

function reconcile(before, after, side) {
    const result = reconcileBindingAfterSwitch({
        before,
        after,
        side,
        switchKind: "voluntary",
        switchConfirmed: true,
        volatileTransfer: false
    });

    assert.equal(
        result.status,
        "evaluated",
        result.reason
    );

    assert.equal(result.probabilitySum, 1);
    assert.equal(result.outcomes.length, 1);

    return result.outcomes[0].state;
}

function checkNoResidual(state) {
    const events = createBindingResidualEvents(SIDES);

    let current = structuredClone(state);

    for (const event of events) {
        const result = resolveBindingResidualEvent({
            event,
            state: current
        });

        assert.equal(
            result.status,
            "evaluated",
            result.reason
        );

        assert.equal(result.outcomes.length, 1);

        current = result.outcomes[0].state;
    }

    compareBoard(current, state);
}

function checkRestrictions(state) {
    for (const side of SIDES) {
        const result = evaluateBindingSwitchRestriction({
            state,
            side
        });

        assert.equal(
            result.status,
            "evaluated",
            result.reason
        );

        assert.equal(result.blockedByBinding, false);
    }
}

function switchAndCompare(battle, before, side, slot) {
    const party = sideObject(battle, side);

    const incoming = party.pokemon[slot - 1];

    assert.ok(incoming);

    assert.notEqual(
        incoming,
        active(battle, side)
    );

    const intermediate = structuredClone(before);

    intermediate[side] = predictedIncoming(incoming);

    // Predict from the pre-switch board.
    // Do not copy the reference post-turn HP.
    const predicted = reconcile(
        before,
        intermediate,
        side
    );

    const logStart = battle.log.length;

    battle.makeChoices(
        side === "own"
            ? "switch " + slot
            : "move 1",
        side === "enemy"
            ? "switch " + slot
            : "move 1"
    );

    const actual = snapshot(battle);

    const log = battle.log.slice(logStart);

    assert.equal(
        actual[side].memberId,
        predicted[side].memberId,
        "switch completion"
    );

    compareBoard(predicted, actual);

    checkNoResidual(predicted);
    checkRestrictions(predicted);

    return {
        actual,
        predicted,
        log
    };
}

function runScenario(scenario, sourceSide, trial) {
    const battle = makeBattle(
        scenario,
        sourceSide,
        trial
    );

    try {
        const targetSide = opposite(sourceSide);

        applyBinding(battle, sourceSide);

        if (scenario === "mutual_binding") {
            applyBinding(battle, targetSide);
        }

        // Establish an ordinary active-turn state.
        battle.makeChoices("move 1", "move 1");

        const before = snapshot(battle);

        assert.equal(
            bindingActive(before, targetSide),
            true
        );

        const switchingSide =
            scenario === "target_switch"
                ? targetSide
                : sourceSide;

        const restriction =
            evaluateBindingSwitchRestriction({
                state: before,
                side: switchingSide
            });

        assert.equal(
            restriction.status,
            "evaluated",
            restriction.reason
        );

        assert.equal(
            restriction.blockedByBinding,
            false
        );

        const first = switchAndCompare(
            battle,
            before,
            switchingSide,
            2
        );

        let transitions = 1;

        if (scenario === "same_species") {
            assert.equal(
                first.actual[switchingSide].species,
                before[switchingSide].species
            );

            assert.notEqual(
                first.actual[switchingSide].memberId,
                before[switchingSide].memberId
            );
        }

        if (scenario === "source_reentry") {
            const party = sideObject(
                battle,
                switchingSide
            );

            const originalMember =
                before[switchingSide].memberId;

            const returnSlot =
                party.pokemon.findIndex(
                    pokemon =>
                        memberIdentity(pokemon) ===
                        originalMember
                ) + 1;

            assert.ok(returnSlot >= 1);

            const returned = switchAndCompare(
                battle,
                first.actual,
                switchingSide,
                returnSlot
            );

            assert.equal(
                returned.actual[switchingSide].memberId,
                originalMember
            );

            assert.equal(
                bindingActive(
                    returned.actual,
                    targetSide
                ),
                false
            );

            transitions++;
        }

        return {
            scenario,
            sourceSide,
            trial,
            transitions
        };

    } finally {
        battle.destroy();
    }
}

const scenarios = [
    "source_switch",
    "source_reentry",
    "same_species",
    "target_switch",
    "mutual_binding"
];

const results = [];
const failures = [];

for (const scenario of scenarios) {
    for (const sourceSide of SIDES) {
        for (let trial = 0; trial < 16; trial++) {
            try {
                results.push(
                    runScenario(
                        scenario,
                        sourceSide,
                        trial
                    )
                );
            } catch (error) {
                failures.push({
                    scenario,
                    sourceSide,
                    trial,
                    error: error.message,
                    stack: error.stack
                });
            }
        }
    }
}

console.log("\n=== REFERENCE GROUP SUMMARY ===");

for (const scenario of scenarios) {
    const passed = results.filter(
        result => result.scenario === scenario
    ).length;

    const failed = failures.filter(
        result => result.scenario === scenario
    ).length;

    console.log(JSON.stringify({
        scenario,
        passed,
        failed,
        expected: 32
    }));
}

console.log("\n=== REFERENCE FAILURES ===");

for (const failure of failures.slice(0, 10)) {
    console.log(JSON.stringify(failure));
}

const transitions = results.reduce(
    (sum, result) => sum + result.transitions,
    0
);

console.log("\n=== REFERENCE TOTAL ===");
console.log("Reference battles: 160");
console.log("Matched battles: " + results.length);
console.log("Matched switch transitions: " + transitions);
console.log("Failures: " + failures.length);

assert.equal(failures.length, 0);
assert.equal(results.length, 160);
assert.equal(transitions, 192);

console.log("SWITCH LIFECYCLE REFERENCE: PASS");
