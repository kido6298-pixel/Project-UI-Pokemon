"use strict";

const assert = require("node:assert/strict");

const {
    reconcileBindingAfterSwitch
} = require("../src/gen4_binding_lifecycle");

const {
    initializeBinding,
    evaluateBindingSwitchRestriction
} = require("../src/gen4_binding_state");

const {
    createBindingResidualEvents,
    resolveBindingResidualEvent
} = require("../src/gen4_residual_binding_event");

function member(memberId, extra = {}) {
    return {
        memberId,
        species: "Blastoise",
        currentHP: 100,
        maxHP: 154,
        baseMaxHP: 154,
        ability: "torrent",
        item: "",
        active: true,
        activeTurns: 2,
        fainted: false,
        status: "",
        volatiles: {},
        config: {
            curHP: 100,
            ability: "torrent",
            item: ""
        },
        ...extra
    };
}

function board() {
    return {
        own: member("own-1"),
        enemy: member("enemy-1"),
        field: {}
    };
}

function bind(state, sourceSide) {
    const result = initializeBinding({
        state,
        sourceSide,
        move: "wrap",
        applicationConfirmed: true
    });

    assert.equal(result.status, "evaluated");

    return result.outcomes.find(
        entry => entry.duration === 5
    ).state;
}

function transition(
    before,
    side,
    incoming,
    switchKind = "voluntary"
) {
    const after = structuredClone(before);

    after[side] = structuredClone(incoming);

    return {
        before,
        after,
        side,
        switchKind,
        switchConfirmed: true,
        volatileTransfer: false
    };
}

function evaluate(input) {
    const result = reconcileBindingAfterSwitch(input);

    assert.equal(result.status, "evaluated");
    assert.equal(result.probabilitySum, 1);
    assert.equal(result.outcomes.length, 1);

    return result.outcomes[0];
}

function held(input) {
    assert.equal(
        reconcileBindingAfterSwitch(input).status,
        "held"
    );
}

function effect(state, side) {
    return state[side].volatiles?.partiallytrapped;
}

let passed = 0;

function test(name, run) {
    run();
    passed++;
    console.log("PASS", name);
}

for (const sourceSide of ["own", "enemy"]) {
    const targetSide =
        sourceSide === "own" ? "enemy" : "own";

    test("source departure " + sourceSide, () => {
        const before = bind(board(), sourceSide);

        const input = transition(
            before,
            sourceSide,
            member(sourceSide + "-2")
        );

        const result = evaluate(input);

        assert.equal(effect(result.state, targetSide), undefined);

        assert.equal(
            result.events[0].reason,
            "binding_source_departed"
        );

        assert.equal(
            result.state[targetSide].currentHP,
            before[targetSide].currentHP
        );
    });

    test("target departure " + targetSide, () => {
        const before = bind(board(), sourceSide);

        const result = evaluate(transition(
            before,
            targetSide,
            member(targetSide + "-2")
        ));

        assert.equal(effect(result.state, targetSide), undefined);

        assert.equal(
            result.events[0].reason,
            "binding_target_departed"
        );
    });

    test("source reentry " + sourceSide, () => {
        const before = bind(board(), sourceSide);

        const departed = evaluate(transition(
            before,
            sourceSide,
            member(sourceSide + "-2")
        )).state;

        const returned = evaluate(transition(
            departed,
            sourceSide,
            member(sourceSide + "-1", {
                activeTurns: 0
            })
        )).state;

        assert.equal(effect(returned, targetSide), undefined);

        const restriction = evaluateBindingSwitchRestriction({
            state: returned,
            side: targetSide
        });

        assert.equal(restriction.status, "evaluated");
        assert.equal(restriction.blockedByBinding, false);
    });
}

test("unbound switch preserves state", () => {
    const input = transition(
        board(),
        "own",
        member("own-2")
    );

    const result = evaluate(input);

    assert.deepEqual(result.state, input.after);
    assert.deepEqual(result.events, []);
});

test("same species different member", () => {
    const before = bind(board(), "enemy");

    const result = evaluate(transition(
        before,
        "enemy",
        member("enemy-2")
    ));

    assert.equal(result.state.enemy.species, "Blastoise");
    assert.equal(effect(result.state, "own"), undefined);
});

test("already cleared by existing implementation", () => {
    const input = transition(
        bind(board(), "enemy"),
        "enemy",
        member("enemy-2")
    );

    delete input.after.own.volatiles.partiallytrapped;

    const result = evaluate(input);

    assert.equal(
        result.events[0].reason,
        "binding_already_cleared"
    );
});

test("confirmed forced switch", () => {
    const result = evaluate(transition(
        bind(board(), "enemy"),
        "own",
        member("own-2"),
        "forced"
    ));

    assert.equal(effect(result.state, "own"), undefined);
});

test("confirmed replacement", () => {
    const before = bind(board(), "enemy");

    before.enemy.currentHP = 0;
    before.enemy.fainted = true;
    before.enemy.active = false;

    const result = evaluate(transition(
        before,
        "enemy",
        member("enemy-2"),
        "replacement"
    ));

    assert.equal(effect(result.state, "own"), undefined);
});

test("mutual binding cleanup", () => {
    const before = bind(
        bind(board(), "own"),
        "enemy"
    );

    const result = evaluate(transition(
        before,
        "own",
        member("own-2")
    ));

    assert.equal(effect(result.state, "own"), undefined);
    assert.equal(effect(result.state, "enemy"), undefined);
    assert.equal(result.events.length, 2);
});

test("unrelated volatile preserved", () => {
    const before = bind(board(), "enemy");

    before.own.volatiles.confusion = {
        active: true
    };

    const result = evaluate(transition(
        before,
        "enemy",
        member("enemy-2")
    ));

    assert.deepEqual(
        result.state.own.volatiles.confusion,
        { active: true }
    );
});

test("config binding mirror cleared", () => {
    const before = bind(board(), "enemy");

    before.own.config.volatiles = structuredClone(
        before.own.volatiles
    );

    const result = evaluate(transition(
        before,
        "enemy",
        member("enemy-2")
    ));

    assert.equal(
        result.state.own.config.volatiles.partiallytrapped,
        undefined
    );
});

test("input immutability", () => {
    const input = transition(
        bind(board(), "enemy"),
        "enemy",
        member("enemy-2")
    );

    const snapshot = structuredClone(input);

    evaluate(input);

    assert.deepEqual(input, snapshot);
});

test("unconfirmed switch held", () => {
    const input = transition(
        board(),
        "own",
        member("own-2")
    );

    input.switchConfirmed = false;
    held(input);
});

test("unsupported transfer held", () => {
    const input = transition(
        board(),
        "own",
        member("own-2")
    );

    input.volatileTransfer = true;
    held(input);
});

test("unknown transfer held", () => {
    const input = transition(
        board(),
        "own",
        member("own-2")
    );

    delete input.volatileTransfer;
    held(input);
});

test("baton pass held", () => {
    held(transition(
        board(),
        "own",
        member("own-2"),
        "batonpass"
    ));
});

test("same member switch held", () => {
    held(transition(
        board(),
        "own",
        member("own-1")
    ));
});

test("simultaneous switch held", () => {
    const input = transition(
        board(),
        "own",
        member("own-2")
    );

    input.after.enemy = member("enemy-2");

    held(input);
});

test("entry faint held", () => {
    held(transition(
        board(),
        "own",
        member("own-2", {
            currentHP: 0,
            fainted: true
        })
    ));
});

test("invalid replacement held", () => {
    held(transition(
        board(),
        "own",
        member("own-2"),
        "replacement"
    ));
});

test("unknown binding held", () => {
    const input = transition(
        board(),
        "own",
        member("own-2")
    );

    input.after.enemy.bindingKnown = false;

    held(input);
});

test("unknown incoming binding held", () => {
    const before = bind(board(), "enemy");

    const incoming = member("own-2");

    incoming.volatiles = structuredClone(
        before.own.volatiles
    );

    held(transition(
        before,
        "own",
        incoming
    ));
});

test("changed duration held", () => {
    const input = transition(
        bind(board(), "enemy"),
        "enemy",
        member("enemy-2")
    );

    input.after.own.volatiles.partiallytrapped.duration--;

    held(input);
});

test("unresolved source held", () => {
    const input = transition(
        bind(board(), "enemy"),
        "enemy",
        member("enemy-2")
    );

    input.after.own.volatiles.partiallytrapped.sourceMemberId =
        "unknown-member";

    held(input);
});

test("residual integration", () => {
    const state = evaluate(transition(
        bind(board(), "enemy"),
        "enemy",
        member("enemy-2")
    )).state;

    const event = createBindingResidualEvents([
        "own",
        "enemy"
    ])[0];

    const result = resolveBindingResidualEvent({
        event,
        state
    });

    assert.equal(result.status, "evaluated");

    assert.equal(
        result.outcomes[0].state.own.currentHP,
        100
    );

    assert.equal(
        result.outcomes[0].reason,
        "binding_not_active"
    );
});

test("diagnostic authorization boundaries", () => {
    const result = reconcileBindingAfterSwitch(
        transition(board(), "own", member("own-2"))
    );

    assert.equal(result.diagnosticOnly, true);
    assert.equal(result.executionAuthorized, false);
    assert.equal(result.formalEvidenceAuthorized, false);
    assert.equal(result.productionSelectionAuthorized, false);
    assert.equal(result.exactEventTimingCalculated, false);
    assert.equal(result.switchLegalityCalculated, false);
    assert.equal(result.residualCalculated, false);
});

assert.equal(passed, 29);

const replay = transition(
    bind(board(), "enemy"),
    "enemy",
    member("enemy-2")
);

const expected = reconcileBindingAfterSwitch(replay);

for (let i = 0; i < 300; i++) {
    assert.deepEqual(
        reconcileBindingAfterSwitch(replay),
        expected
    );
}

console.log("Core lifecycle tests: " + passed + "/29 PASS");
console.log("Deterministic replay: 300/300 PASS");
console.log("BINDING LIFECYCLE TEST: PASS");
