"use strict";

const assert = require("node:assert/strict");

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

function fixture() {
    return {
        own: {
            species: "Blastoise",
            memberId: "own-1",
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
                ability: "torrent"
            },
            volatiles: {
                partiallytrapped: {
                    active: true,
                    move: "wrap",
                    sourceSide: "enemy",
                    sourceMemberId: "enemy-1",
                    duration: 4,
                    boundDivisor: 16
                }
            }
        },
        enemy: {
            species: "Blastoise",
            memberId: "enemy-1",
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
                ability: "torrent"
            },
            volatiles: {}
        },
        field: {}
    };
}

function resolve(state, side = "own") {
    const event = createBindingResidualEvents([
        side,
        side === "own" ? "enemy" : "own"
    ])[0];

    return resolveBindingResidualEvent({
        event,
        state
    });
}

function outcome(state, side = "own") {
    const result = resolve(state, side);

    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 1);
    assert.equal(result.outcomes[0].probability, 1);

    return result.outcomes[0];
}

function expectHeld(state, reason) {
    const before = structuredClone(state);
    const result = resolve(state);

    assert.equal(result.status, "held");
    assert.equal(result.reason, reason);
    assert.deepEqual(result.outcomes, []);
    assert.deepEqual(state, before);
}

function effect(state) {
    return state.own.volatiles.partiallytrapped;
}

function setAbility(state, ability) {
    state.own.ability = ability;
    state.own.config.ability = ability;
}

test("event ordering", () => {
    const events = createBindingResidualEvents([
        "enemy",
        "own"
    ]);

    assert.deepEqual(
        events.map(event => event.side),
        ["enemy", "own"]
    );

    for (const event of events) {
        assert.equal(event.order, 10);
        assert.equal(event.subOrder, 9);
        assert.equal(event.mode, "individual");
    }
});

test("invalid event ordering rejected", () => {
    for (const order of [
        [],
        ["own", "own"],
        ["own", "other"],
        null
    ]) {
        assert.throws(() =>
            createBindingResidualEvents(order)
        );
    }
});

for (const move of BINDING_MOVES) {
    test("binding move " + move, () => {
        const state = fixture();

        effect(state).move = move;

        const result = outcome(state);

        assert.equal(result.state.own.currentHP, 91);
        assert.equal(
            result.state.own.config.curHP,
            91
        );
        assert.equal(effect(result.state).duration, 3);
    });
}

test("input remains immutable", () => {
    const state = fixture();
    const before = structuredClone(state);

    outcome(state);

    assert.deepEqual(state, before);
});

test("no binding", () => {
    const state = fixture();

    delete state.own.volatiles.partiallytrapped;

    const result = outcome(state);

    assert.deepEqual(result.state, state);
});

test("explicit inactive binding", () => {
    const state = fixture();

    effect(state).active = false;

    assert.deepEqual(
        outcome(state).state,
        state
    );
});

test("fainted target skipped", () => {
    const state = fixture();

    state.own.currentHP = 0;

    assert.equal(
        outcome(state).reason,
        "binding_target_already_fainted"
    );
});

test("minimum damage", () => {
    const state = fixture();

    state.own.maxHP = 10;
    state.own.baseMaxHP = 10;
    state.own.currentHP = 10;

    assert.equal(
        outcome(state).state.own.currentHP,
        9
    );
});

test("base max HP used", () => {
    const state = fixture();

    state.own.maxHP = 200;
    state.own.baseMaxHP = 160;

    assert.equal(
        outcome(state).state.own.currentHP,
        90
    );
});

test("lethal damage clamps HP", () => {
    const state = fixture();

    state.own.currentHP = 3;

    const result = outcome(state);

    assert.equal(result.state.own.currentHP, 0);
    assert.equal(result.state.own.config.curHP, 0);
    assert.equal(result.state.own.fainted, true);
    assert.equal(effect(result.state), undefined);
});

test("expiration before damage", () => {
    const state = fixture();

    effect(state).duration = 1;

    const result = outcome(state);

    assert.equal(result.state.own.currentHP, 100);
    assert.equal(effect(result.state), undefined);
    assert.equal(
        result.reason,
        "binding_duration_expired"
    );
});

test("magic guard preserves duration progression", () => {
    const state = fixture();

    setAbility(state, "magicguard");

    const result = outcome(state);

    assert.equal(result.state.own.currentHP, 100);
    assert.equal(effect(result.state).duration, 3);
});

test("shed shell does not prevent damage", () => {
    const state = fixture();

    state.own.item = "shedshell";

    assert.equal(
        outcome(state).state.own.currentHP,
        91
    );
});

test("source fainted", () => {
    const state = fixture();

    state.enemy.currentHP = 0;
    state.enemy.fainted = true;

    const result = outcome(state);

    assert.equal(result.state.own.currentHP, 100);
    assert.equal(effect(result.state), undefined);
});

test("source replaced by same species", () => {
    const state = fixture();

    state.enemy.memberId = "enemy-2";

    const result = outcome(state);

    assert.equal(result.state.own.currentHP, 100);
    assert.equal(effect(result.state), undefined);
});

test("source inactive", () => {
    const state = fixture();

    state.enemy.active = false;

    assert.equal(
        effect(outcome(state).state),
        undefined
    );
});

test("source active turns zero", () => {
    const state = fixture();

    state.enemy.activeTurns = 0;

    assert.equal(
        effect(outcome(state).state),
        undefined
    );
});

test("source identity unknown", () => {
    const state = fixture();

    delete state.enemy.memberId;

    expectHeld(
        state,
        "binding_source_identity_unknown"
    );
});

test("source activity unknown", () => {
    const state = fixture();

    delete state.enemy.activeTurns;

    expectHeld(
        state,
        "binding_source_activity_unknown"
    );
});

test("unknown binding state", () => {
    const state = fixture();

    state.own.bindingKnown = false;

    expectHeld(
        state,
        "binding_state_unknown"
    );
});

test("boolean binding rejected", () => {
    const state = fixture();

    state.own.volatiles.partiallytrapped = true;

    expectHeld(
        state,
        "binding_state_unknown"
    );
});

test("unknown duration", () => {
    const state = fixture();

    delete effect(state).duration;

    expectHeld(
        state,
        "binding_duration_unknown"
    );
});

test("invalid duration", () => {
    const state = fixture();

    effect(state).duration = 7;

    expectHeld(
        state,
        "binding_duration_unknown"
    );
});

test("unsupported divisor", () => {
    const state = fixture();

    effect(state).boundDivisor = 8;

    expectHeld(
        state,
        "binding_context_unsupported"
    );
});

test("unsupported move", () => {
    const state = fixture();

    effect(state).move = "meanlook";

    expectHeld(
        state,
        "binding_context_unsupported"
    );
});

test("invalid source side", () => {
    const state = fixture();

    effect(state).sourceSide = "own";

    expectHeld(
        state,
        "binding_context_unsupported"
    );
});

test("unknown ability", () => {
    const state = fixture();

    setAbility(state, "unknown");

    expectHeld(
        state,
        "binding_target_ability_unknown"
    );
});

test("ability conflict", () => {
    const state = fixture();

    state.own.config.ability = "magicguard";

    expectHeld(
        state,
        "binding_target_ability_unknown"
    );
});

test("confirmed ability suppression permits binding damage", () => {
    const state = fixture();

    state.own.abilitySuppressed = true;

    const event = {
        id:"binding_residual_own",
        order:10,
        subOrder:9,
        mode:"individual",
        side:"own"
    };

    const resolver = require(
        "../src/gen4_residual_binding_event"
    ).resolveBindingResidualEvent;

    const original = structuredClone(state);

    const result = resolver({event,state});

    assert.equal(result.status,"evaluated");
    assert.equal(result.outcomes.length,1);

    const outcome = result.outcomes[0];

    assert.equal(outcome.probability,1);
    assert.equal(outcome.reason,"binding_damage");
    assert.equal(outcome.state.own.currentHP,91);
    assert.equal(outcome.state.enemy.currentHP,100);
    assert.equal(outcome.state.own.abilitySuppressed,true);
    assert.equal(outcome.state.own.ability,"torrent");
    assert.deepEqual(state,original);
});

test("base max HP unknown", () => {
    const state = fixture();

    delete state.own.baseMaxHP;

    expectHeld(
        state,
        "binding_base_max_hp_unknown"
    );
});

test("reverse binding orientation", () => {
    const state = fixture();

    delete state.own.volatiles.partiallytrapped;

    state.enemy.volatiles.partiallytrapped = {
        active: true,
        move: "wrap",
        sourceSide: "own",
        sourceMemberId: "own-1",
        duration: 4,
        boundDivisor: 16
    };

    const result = outcome(state, "enemy");

    assert.equal(result.state.enemy.currentHP, 91);
    assert.equal(result.state.own.currentHP, 100);
});

for (const duration of [3, 4, 5, 6]) {
    test("duration sequence " + duration, () => {
        let state = fixture();

        effect(state).duration = duration;

        let damageTurns = 0;

        for (let i = 0; i < 6; i++) {
            if (!effect(state)) {
                break;
            }

            const before = state.own.currentHP;

            state = outcome(state).state;

            if (state.own.currentHP < before) {
                damageTurns++;
            }
        }

        assert.equal(damageTurns, duration - 1);
        assert.equal(effect(state), undefined);
    });
}

test("scheduler integration", () => {
    const state = fixture();

    const result = evaluateResidualSchedule({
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

    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 1);
    assert.equal(
        result.outcomes[0].state.own.currentHP,
        91
    );
    assert.equal(result.diagnosticOnly, true);
    assert.equal(result.executionAuthorized, false);
});

test("scheduler terminal result", () => {
    const state = fixture();

    state.own.currentHP = 1;

    const result = evaluateResidualSchedule({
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

    assert.equal(result.status, "evaluated");
    assert.equal(result.lossChance, 1);
});

console.log("Core binding tests: " + passed + "/" + passed);

let arithmeticCases = 0;

for (let maxHP = 1; maxHP <= 714; maxHP++) {
    const state = fixture();

    state.own.maxHP = maxHP;
    state.own.baseMaxHP = maxHP;
    state.own.currentHP = maxHP;

    const result = outcome(state);

    assert.equal(
        result.state.own.currentHP,
        Math.max(
            0,
            maxHP - Math.max(
                1,
                Math.floor(maxHP / 16)
            )
        )
    );

    arithmeticCases++;
}

assert.equal(arithmeticCases, 714);

console.log("HP arithmetic: 714/714 PASS");

for (let i = 0; i < 300; i++) {
    const state = fixture();

    state.own.currentHP = 1 + (i % 154);
    effect(state).duration = 1 + (i % 6);

    const before = structuredClone(state);

    assert.deepEqual(
        resolve(state),
        resolve(state)
    );

    assert.deepEqual(state, before);
}

console.log("Deterministic replay: 300/300 PASS");
console.log("BINDING EVENT TEST: PASS");
