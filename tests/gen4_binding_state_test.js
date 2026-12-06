"use strict";

const assert = require("node:assert/strict");

const {
    getBindingDurationDistribution,
    initializeBinding,
    evaluateBindingSwitchRestriction
} = require("../src/gen4_binding_state");

const {
    BINDING_MOVES,
    createBindingResidualEvents,
    resolveBindingResidualEvent
} = require("../src/gen4_residual_binding_event");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

let passed = 0;

function test(name, callback) {
    callback();
    passed++;
    console.log("PASS " + name);
}

function member(memberId) {
    return {
        species: "Blastoise",
        memberId,
        currentHP: 100,
        maxHP: 154,
        baseMaxHP: 154,
        ability: "torrent",
        item: "",
        active: true,
        activeTurns: 2,
        fainted: false,
        config: {
            curHP: 100,
            ability: "torrent",
            item: ""
        },
        volatiles: {}
    };
}

function fixture() {
    return {
        own: member("own-1"),
        enemy: member("enemy-1"),
        field: {}
    };
}

function setItem(pokemon, item) {
    pokemon.item = item;
    pokemon.config.item = item;
}

function setAbility(pokemon, ability) {
    pokemon.ability = ability;
    pokemon.config.ability = ability;
}

function init(state, options = {}) {
    return initializeBinding({
        state,
        sourceSide: "enemy",
        move: "wrap",
        applicationConfirmed: true,
        ...options
    });
}

function expectHeld(result, reason) {
    assert.equal(result.status, "held");
    assert.equal(result.reason, reason);
    assert.deepEqual(result.outcomes, []);
}

function boundState() {
    const result = init(fixture());

    assert.equal(result.status, "evaluated");

    return result.outcomes[0].state;
}

function switchCheck(state, side = "own") {
    return evaluateBindingSwitchRestriction({
        state,
        side
    });
}

function blocked(state, expected) {
    const result = switchCheck(state);

    assert.equal(result.status, "evaluated");
    assert.equal(result.blockedByBinding, expected);
    assert.equal(result.overallSwitchLegality, null);
    assert.equal(result.executionAuthorized, false);

    return result;
}

test("standard duration distribution", () => {
    const result = getBindingDurationDistribution(
        fixture().enemy
    );

    assert.equal(result.status, "evaluated");
    assert.equal(result.probabilitySum, 1);

    assert.deepEqual(
        result.outcomes.map(x => x.duration),
        [3, 4, 5, 6]
    );

    assert.deepEqual(
        result.outcomes.map(x => x.probability),
        [0.25, 0.25, 0.25, 0.25]
    );

    assert.deepEqual(
        result.outcomes.map(x => x.damageTurns),
        [2, 3, 4, 5]
    );
});

test("grip claw duration", () => {
    const state = fixture();

    setItem(state.enemy, "gripclaw");

    const result =
        getBindingDurationDistribution(state.enemy);

    assert.deepEqual(result.outcomes, [{
        duration: 6,
        damageTurns: 5,
        probability: 1
    }]);
});

for (const mode of [
    "klutz",
    "embargo",
    "itemSuppressed"
]) {
    test("grip claw disabled by " + mode, () => {
        const state = fixture();

        setItem(state.enemy, "gripclaw");

        if (mode === "klutz") {
            setAbility(state.enemy, "klutz");
        } else if (mode === "embargo") {
            state.enemy.volatiles.embargo = {
                active: true
            };
        } else {
            state.enemy.itemSuppressed = true;
        }

        const result =
            getBindingDurationDistribution(state.enemy);

        assert.equal(result.status, "evaluated");
        assert.equal(result.outcomes.length, 4);
        assert.equal(result.probabilitySum, 1);
    });
}

test("target grip claw does not extend duration", () => {
    const state = fixture();

    setItem(state.own, "gripclaw");

    assert.equal(init(state).outcomes.length, 4);
});

test("unknown source item", () => {
    const state = fixture();

    state.enemy.itemKnown = false;

    expectHeld(
        init(state),
        "binding_source_item_unknown"
    );
});

test("source item conflict", () => {
    const state = fixture();

    state.enemy.item = "gripclaw";

    expectHeld(
        init(state),
        "binding_source_item_unknown"
    );
});

test("unknown item suppression", () => {
    const state = fixture();

    setItem(state.enemy, "gripclaw");

    state.enemy.itemSuppressed = "unknown";

    expectHeld(
        init(state),
        "binding_source_item_unknown"
    );
});

test("unknown ability with grip claw", () => {
    const state = fixture();

    setItem(state.enemy, "gripclaw");

    state.enemy.abilityKnown = false;

    expectHeld(
        init(state),
        "binding_source_item_unknown"
    );
});

for (const move of BINDING_MOVES) {
    test("initialize " + move, () => {
        const result = init(fixture(), { move });

        assert.equal(result.status, "evaluated");
        assert.equal(result.outcomes.length, 4);

        for (const branch of result.outcomes) {
            const effect =
                branch.state.own.volatiles.partiallytrapped;

            assert.equal(effect.move, move);
            assert.equal(effect.sourceSide, "enemy");
            assert.equal(effect.sourceMemberId, "enemy-1");
            assert.equal(effect.boundDivisor, 16);
            assert.equal(effect.duration, branch.duration);
            assert.equal(branch.state.own.currentHP, 100);
        }
    });
}

test("reverse orientation", () => {
    const result = init(fixture(), {
        sourceSide: "own"
    });

    assert.equal(result.status, "evaluated");

    assert.equal(
        result.outcomes[0]
            .state.enemy.volatiles.partiallytrapped
            .sourceMemberId,
        "own-1"
    );
});

test("initialization immutable", () => {
    const state = fixture();
    const before = structuredClone(state);

    init(state);

    assert.deepEqual(state, before);
});

test("branch isolation", () => {
    const result = init(fixture());

    result.outcomes[0]
        .state.own.volatiles.partiallytrapped.duration = 99;

    assert.equal(
        result.outcomes[1]
            .state.own.volatiles.partiallytrapped.duration,
        4
    );
});

test("application must be confirmed", () => {
    expectHeld(
        init(fixture(), {
            applicationConfirmed: false
        }),
        "binding_application_unconfirmed"
    );
});

test("unsupported move", () => {
    expectHeld(
        init(fixture(), { move: "meanlook" }),
        "binding_initialization_invalid"
    );
});

test("fainted source", () => {
    const state = fixture();

    state.enemy.currentHP = 0;

    expectHeld(
        init(state),
        "binding_participant_fainted"
    );
});

test("fainted target", () => {
    const state = fixture();

    state.own.currentHP = 0;

    expectHeld(
        init(state),
        "binding_participant_fainted"
    );
});

test("missing source identity", () => {
    const state = fixture();

    delete state.enemy.memberId;

    expectHeld(
        init(state),
        "binding_participant_identity_unknown"
    );
});

test("unknown existing binding", () => {
    const state = fixture();

    state.own.bindingKnown = false;

    expectHeld(
        init(state),
        "binding_target_state_unknown"
    );
});

test("same move reapplication preserves binding", () => {
    const state = boundState();
    const effect = state.own.volatiles.partiallytrapped;
    const before = structuredClone(state);

    const result = init(state, {
        move: effect.move
    });

    assert.equal(result.status, "evaluated");
    assert.equal(
        result.reason,
        "binding_reapplication_preserved"
    );
    assert.equal(result.outcomes.length, 1);
    assert.equal(result.outcomes[0].probability, 1);
    assert.equal(result.probabilitySum, 1);
    assert.equal(
        result.outcomes[0].duration,
        effect.duration
    );
    assert.deepEqual(result.outcomes[0].state, before);
    assert.deepEqual(state, before);
});

test("different move reapplication preserves original move", () => {
    const state = boundState();
    const effect = state.own.volatiles.partiallytrapped;
    effect.move = "wrap";

    const before = structuredClone(state);

    const result = init(state, {
        move: "firespin"
    });

    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 1);
    assert.equal(result.outcomes[0].probability, 1);
    assert.deepEqual(result.outcomes[0].state, before);
    assert.deepEqual(state, before);
});

test("reapplication preserves every remaining duration", () => {
    for (let duration = 1; duration <= 6; duration++) {
        const state = boundState();

        state.own.volatiles.partiallytrapped.duration =
            duration;

        const result = init(state, {
            move: "firespin"
        });

        assert.equal(result.status, "evaluated");
        assert.equal(result.outcomes.length, 1);
        assert.equal(result.outcomes[0].duration, duration);
        assert.equal(
            result.outcomes[0].damageTurns,
            duration - 1
        );
        assert.equal(result.outcomes[0].probability, 1);
    }
});

test("grip claw does not refresh existing duration", () => {
    const state = boundState();

    setItem(state.enemy, "gripclaw");

    state.own.volatiles.partiallytrapped.duration = 2;

    const result = init(state);

    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 1);
    assert.equal(result.outcomes[0].duration, 2);
    assert.equal(result.outcomes[0].probability, 1);
});

test("reapplication does not mutate original state", () => {
    const state = boundState();
    const before = structuredClone(state);

    const result = init(state);

    assert.equal(result.status, "evaluated");

    result.outcomes[0].state.own
        .volatiles.partiallytrapped.duration = 99;

    assert.deepEqual(state, before);
});

test("different binding source remains held", () => {
    const state = boundState();

    state.own.volatiles.partiallytrapped.sourceMemberId =
        "enemy-old";

    expectHeld(
        init(state),
        "binding_reapplication_context_unknown"
    );
});

test("invalid existing duration remains held", () => {
    const state = boundState();

    state.own.volatiles.partiallytrapped.duration = 0;

    expectHeld(
        init(state),
        "binding_reapplication_context_unknown"
    );
});

test("invalid existing binding move remains held", () => {
    const state = boundState();

    state.own.volatiles.partiallytrapped.move =
        "meanlook";

    expectHeld(
        init(state),
        "binding_reapplication_context_unknown"
    );
});

test("invalid existing divisor remains held", () => {
    const state = boundState();

    state.own.volatiles.partiallytrapped.boundDivisor = 8;

    expectHeld(
        init(state),
        "binding_reapplication_context_unknown"
    );
});

test("unbound switch", () => {
    blocked(fixture(), false);
});

test("binding restricts switch", () => {
    blocked(boundState(), true);
});

test("magic guard still restricts switch", () => {
    const state = boundState();

    setAbility(state.own, "magicguard");

    blocked(state, true);
});

test("shed shell bypasses binding restriction", () => {
    const state = boundState();

    setItem(state.own, "shedshell");

    blocked(state, false);
});

test("klutz disables shed shell", () => {
    const state = boundState();

    setItem(state.own, "shedshell");
    setAbility(state.own, "klutz");

    blocked(state, true);
});

test("embargo disables shed shell", () => {
    const state = boundState();

    setItem(state.own, "shedshell");

    state.own.volatiles.embargo = {
        active: true
    };

    blocked(state, true);
});

test("unknown target item holds switch assessment", () => {
    const state = boundState();

    state.own.itemKnown = false;

    expectHeld(
        switchCheck(state),
        "binding_switch_item_unknown"
    );
});

test("source fainted releases restriction", () => {
    const state = boundState();

    state.enemy.currentHP = 0;

    blocked(state, false);
});

test("same species replacement releases restriction", () => {
    const state = boundState();

    state.enemy.memberId = "enemy-2";

    blocked(state, false);
});

test("inactive source releases restriction", () => {
    const state = boundState();

    state.enemy.active = false;

    blocked(state, false);
});

test("unknown source activity holds", () => {
    const state = boundState();

    delete state.enemy.active;

    expectHeld(
        switchCheck(state),
        "binding_switch_source_unknown"
    );
});

test("duration one still restricts before expiration", () => {
    const state = boundState();

    state.own.volatiles.partiallytrapped.duration = 1;

    blocked(state, true);
});

test("binding initialization connects to residual event", () => {
    const result = init(fixture());

    for (const branch of result.outcomes) {
        const state = branch.state;

        const residual = evaluateResidualSchedule({
            own: state.own,
            enemy: state.enemy,
            field: state.field,
            ownBench: 0,
            enemyBench: 0,
            schedule: createBindingResidualEvents([
                "own",
                "enemy"
            ])
        }, resolveBindingResidualEvent);

        assert.equal(residual.status, "evaluated");
        assert.equal(residual.outcomes.length, 1);

        const next = residual.outcomes[0].state;

        assert.equal(next.own.currentHP, 91);

        assert.equal(
            next.own.volatiles.partiallytrapped.duration,
            branch.duration - 1
        );
    }
});

test("shed shell bypass does not prevent damage", () => {
    const state = boundState();

    setItem(state.own, "shedshell");

    blocked(state, false);

    const result = resolveBindingResidualEvent({
        event: createBindingResidualEvents([
            "own",
            "enemy"
        ])[0],
        state
    });

    assert.equal(result.status, "evaluated");

    assert.equal(
        result.outcomes[0].state.own.currentHP,
        91
    );
});

test("duration branch probabilities preserved", () => {
    const result = init(fixture());

    let totalProbability = 0;
    let expectedDamageTurns = 0;

    for (const branch of result.outcomes) {
        let state = branch.state;
        let damageTurns = 0;

        while (state.own.volatiles.partiallytrapped) {
            const before = state.own.currentHP;

            const residual = resolveBindingResidualEvent({
                event: createBindingResidualEvents([
                    "own",
                    "enemy"
                ])[0],
                state
            });

            assert.equal(residual.status, "evaluated");

            state = residual.outcomes[0].state;

            if (state.own.currentHP < before) {
                damageTurns++;
            }

            assert.ok(damageTurns <= 5);
        }

        assert.equal(damageTurns, branch.damageTurns);

        totalProbability += branch.probability;

        expectedDamageTurns +=
            damageTurns * branch.probability;
    }

    assert.equal(totalProbability, 1);
    assert.equal(expectedDamageTurns, 3.5);
});

console.log(
    "Core binding state tests: " +
    passed + "/" + passed + " PASS"
);

for (let i = 0; i < 300; i++) {
    const state = fixture();

    if (i % 2 === 0) {
        setItem(state.enemy, "gripclaw");
    }

    if (i % 3 === 0) {
        setAbility(state.enemy, "klutz");
    }

    const before = structuredClone(state);

    assert.deepEqual(
        init(state),
        init(state)
    );

    assert.deepEqual(state, before);
}

console.log("Deterministic replay: 300/300 PASS");
console.log("BINDING STATE TEST: PASS");
