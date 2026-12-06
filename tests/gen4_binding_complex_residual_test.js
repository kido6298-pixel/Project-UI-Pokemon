"use strict";

const assert = require("node:assert/strict");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

const {
    createWeatherResidualEvent,
    resolveWeatherResidualEvent
} = require("../src/gen4_residual_weather_event");

const {
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
} = require("../src/gen4_residual_item_event");

const {
    createStatusResidualEvents,
    resolveStatusResidualEvent
} = require("../src/gen4_residual_status_event");

const {
    createBindingResidualEvents,
    resolveBindingResidualEvent
} = require("../src/gen4_residual_binding_event");

const {
    createRecoveryResidualEvents,
    resolveRecoveryResidualEvent
} = require("../src/gen4_residual_recovery_event");

const {
    createOrbResidualEvents,
    resolveOrbResidualEvent
} = require("../src/gen4_residual_orb_event");

const clone = value => JSON.parse(JSON.stringify(value));

function member(side, overrides = {}) {
    return {
        species: "Blastoise",
        memberId: side + "-1",
        currentHP: 100,
        maxHP: 160,
        baseMaxHP: 160,
        ability: "torrent",
        item: "",
        types: ["Water"],
        status: "",
        toxicCounter: 0,
        active: true,
        activeTurns: 2,
        fainted: false,
        volatiles: {},
        ...overrides
    };
}

function bind(target, sourceSide, duration = 4) {
    target.volatiles.partiallytrapped = {
        active: true,
        move: "wrap",
        sourceSide,
        sourceMemberId: sourceSide + "-1",
        duration,
        boundDivisor: 16
    };

    return target;
}

function setup(options = {}) {
    return {
        own: bind(member("own", options.own), "enemy"),
        enemy: member("enemy", options.enemy),
        field: {
            weather: "none",
            weatherSuppressed: false,
            ...options.field
        },
        ownBench: options.ownBench ?? 1,
        enemyBench: options.enemyBench ?? 1
    };
}

function buildSchedule() {
    const order = ["own", "enemy"];
    const resolvers = new Map();

    function register(events, resolver) {
        for (const event of events) {
            assert.ok(event && typeof event.id === "string");
            assert.equal(resolvers.has(event.id), false);
            resolvers.set(event.id, {event, resolver});
        }
    }

    register(
        [createWeatherResidualEvent()],
        resolveWeatherResidualEvent
    );

    register(
        createRecoveryResidualEvents(order),
        resolveRecoveryResidualEvent
    );

    register(
        createHeldItemResidualEvents(order),
        resolveHeldItemResidualEvent
    );

    register(
        createStatusResidualEvents(order),
        resolveStatusResidualEvent
    );

    register(
        createBindingResidualEvents(order),
        resolveBindingResidualEvent
    );

    register(
        createOrbResidualEvents(order),
        resolveOrbResidualEvent
    );

    const schedule = Array.from(resolvers.values())
        .map(entry => entry.event)
        .sort((a, b) =>
            a.order - b.order ||
            a.subOrder - b.subOrder
        );

    return {schedule, resolvers};
}

function evaluate(input) {
    const before = clone(input);
    const {schedule, resolvers} = buildSchedule();

    const result = evaluateResidualSchedule(
        {
            ...input,
            schedule,
            maxBranches: 4096
        },
        context => {
            const entry = resolvers.get(context.event.id);
            assert.ok(entry);
            return entry.resolver(context);
        }
    );

    assert.deepEqual(input, before);

    assert.equal(
        result.status,
        "evaluated",
        JSON.stringify(result)
    );

    assert.equal(result.outcomes.length, 1);
    assert.equal(result.probabilitySum, 1);
    assert.equal(result.executionAuthorized, false);
    assert.equal(result.productionSelectionAuthorized, false);

    return result.outcomes[0];
}

function hp(outcome, own, enemy) {
    assert.equal(outcome.state.own.currentHP, own);
    assert.equal(outcome.state.enemy.currentHP, enemy);
}

function bindingState(outcome) {
    return outcome.state.own.volatiles?.partiallytrapped;
}

function activeBinding(outcome) {
    const effect = bindingState(outcome);
    return Boolean(effect && effect.active !== false);
}

let passed = 0;

function test(name, callback) {
    callback();
    passed++;
    console.log("PASS " + name);
}

test("complete schedule order", () => {
    const {schedule} = buildSchedule();

    for (let i = 1; i < schedule.length; i++) {
        const a = schedule[i - 1];
        const b = schedule[i];

        assert.ok(
            a.order < b.order ||
            (
                a.order === b.order &&
                a.subOrder <= b.subOrder
            )
        );
    }

    const expected = [
        [8, 0],
        [10, 1],
        [10, 2],
        [10, 4],
        [10, 5],
        [10, 6],
        [10, 9],
        [10, 20]
    ];

    const actual = Array.from(new Set(
        schedule.map(e => `${e.order}:${e.subOrder}`)
    ));

    assert.deepEqual(
        actual,
        expected.map(e => e.join(":"))
    );
});

test("binding only", () => {
    const out = evaluate(setup());
    hp(out, 90, 100);
    assert.equal(bindingState(out).duration, 3);
});

test("leftovers before binding", () => {
    const out = evaluate(setup({
        own: {item: "leftovers"}
    }));

    hp(out, 100, 100);
});

test("burn before binding", () => {
    const out = evaluate(setup({
        own: {status: "brn"}
    }));

    hp(out, 70, 100);
});

test("poison before binding", () => {
    const out = evaluate(setup({
        own: {status: "psn"}
    }));

    hp(out, 70, 100);
});

test("toxic progression before binding", () => {
    const out = evaluate(setup({
        own: {status: "tox", toxicCounter: 2}
    }));

    hp(out, 60, 100);
    assert.equal(out.state.own.toxicCounter, 3);
});

test("sandstorm before binding", () => {
    const out = evaluate(setup({
        field: {weather: "sandstorm"}
    }));

    hp(out, 80, 90);
});

test("hail before binding", () => {
    const out = evaluate(setup({
        field: {weather: "hail"}
    }));

    hp(out, 80, 90);
});

test("weather leftovers burn binding", () => {
    const out = evaluate(setup({
        own: {
            item: "leftovers",
            status: "brn"
        },
        field: {weather: "sandstorm"}
    }));

    hp(out, 70, 90);
});

test("magic guard blocks residual damage", () => {
    const out = evaluate(setup({
        own: {
            species: "Clefable",
            ability: "magicguard",
            types: ["Normal"],
            status: "brn"
        },
        field: {weather: "sandstorm"}
    }));

    hp(out, 100, 90);
    assert.equal(bindingState(out).duration, 3);
});

test("source faints from weather with reserve", () => {
    const out = evaluate(setup({
        enemy: {currentHP: 5},
        field: {weather: "sandstorm"}
    }));

    hp(out, 90, 0);
    assert.equal(activeBinding(out), false);
    assert.equal(out.classification, "ongoing");
    assert.equal(out.replacementRequired.enemy, true);
});

test("source final faint stops later events", () => {
    const out = evaluate(setup({
        enemy: {currentHP: 5},
        enemyBench: 0,
        field: {weather: "sandstorm"}
    }));

    hp(out, 90, 0);
    assert.equal(out.classification, "win");
});

test("source burn faint releases binding", () => {
    const out = evaluate(setup({
        enemy: {
            currentHP: 5,
            status: "brn"
        }
    }));

    hp(out, 100, 0);
    assert.equal(activeBinding(out), false);
    assert.equal(out.replacementRequired.enemy, true);
});

test("target status faint prevents binding damage", () => {
    const out = evaluate(setup({
        own: {
            currentHP: 15,
            status: "brn"
        }
    }));

    hp(out, 0, 100);
    assert.equal(out.replacementRequired.own, true);

    const events = out.events.filter(
        event => event.id === "binding_residual_own"
    );

    assert.equal(events.length, 1);
    assert.equal(events[0].resolverInvoked, false);
});

test("leftovers prevents binding faint", () => {
    const out = evaluate(setup({
        own: {
            currentHP: 5,
            item: "leftovers"
        },
        ownBench: 0
    }));

    hp(out, 5, 100);
    assert.equal(out.classification, "ongoing");
});

test("binding final faint", () => {
    const out = evaluate(setup({
        own: {currentHP: 5},
        ownBench: 0
    }));

    hp(out, 0, 100);
    assert.equal(out.classification, "loss");
});

test("binding faint with reserve", () => {
    const out = evaluate(setup({
        own: {currentHP: 5}
    }));

    hp(out, 0, 100);
    assert.equal(out.classification, "ongoing");
    assert.equal(out.replacementRequired.own, true);
});

test("atomic weather double final faint", () => {
    const out = evaluate(setup({
        own: {currentHP: 5},
        enemy: {currentHP: 5},
        ownBench: 0,
        enemyBench: 0,
        field: {weather: "hail"}
    }));

    hp(out, 0, 0);
    assert.equal(out.classification, "draw");
});

test("flame orb activates after binding", () => {
    const out = evaluate(setup({
        own: {item: "flameorb"}
    }));

    hp(out, 90, 100);
    assert.equal(out.state.own.status, "brn");
});

test("toxic orb activates after binding", () => {
    const out = evaluate(setup({
        own: {item: "toxicorb"}
    }));

    hp(out, 90, 100);
    assert.equal(out.state.own.status, "tox");
    assert.equal(out.state.own.toxicCounter, 0);
});

test("binding final faint prevents orb activation", () => {
    const out = evaluate(setup({
        own: {
            currentHP: 5,
            item: "flameorb"
        },
        ownBench: 0
    }));

    hp(out, 0, 100);
    assert.equal(out.classification, "loss");
    assert.equal(out.state.own.status, "");
});

test("ingrain before binding", () => {
    const input = setup();
    input.own.volatiles.ingrain = true;

    const out = evaluate(input);
    hp(out, 100, 100);
});

test("aqua ring before binding", () => {
    const input = setup();
    input.own.volatiles.aquaring = true;

    const out = evaluate(input);
    hp(out, 100, 100);
});

test("multiple recovery events before binding", () => {
    const input = setup({
        own: {item: "leftovers"}
    });

    input.own.volatiles.ingrain = true;
    input.own.volatiles.aquaring = true;

    const out = evaluate(input);
    hp(out, 120, 100);
});

test("binding expiration prevents damage", () => {
    const input = setup({
        own: {status: "brn"}
    });

    input.own.volatiles.partiallytrapped.duration = 1;

    const out = evaluate(input);

    hp(out, 80, 100);
    assert.equal(activeBinding(out), false);
});

test("mutual binding", () => {
    const input = setup();
    bind(input.enemy, "own");

    const out = evaluate(input);
    hp(out, 90, 90);
});

test("mutual binding source faints first", () => {
    const input = setup({
        own: {currentHP: 5}
    });

    bind(input.enemy, "own");

    const out = evaluate(input);
    hp(out, 0, 100);
    assert.equal(out.replacementRequired.own, true);
});

assert.equal(passed, 27);

console.log("Complex integration cases: 27/27 PASS");

const deterministicInput = setup({
    own: {
        item: "leftovers",
        status: "brn"
    },
    field: {weather: "sandstorm"}
});

const baseline = JSON.stringify(
    evaluate(deterministicInput)
);

for (let i = 0; i < 300; i++) {
    assert.equal(
        JSON.stringify(evaluate(deterministicInput)),
        baseline
    );
}

console.log("Deterministic checks: 300/300 PASS");
console.log("BINDING COMPLEX RESIDUAL TEST: PASS");
