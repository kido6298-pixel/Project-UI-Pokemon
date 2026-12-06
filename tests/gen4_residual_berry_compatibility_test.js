"use strict";

const assert = require("node:assert/strict");
const {Dex} = require("pokemon-showdown");

const {
    SUPPORTED_BERRIES
} = require("../src/gen4_berry_eligibility");

const {
    SUPPORTED
} = require("../src/gen4_berry_consumption");

const {
    createWeatherResidualEvent,
    resolveWeatherResidualEvent
} = require("../src/gen4_residual_weather_event");

const {
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
} = require("../src/gen4_residual_item_event");

const {
    createOrbResidualEvents,
    resolveOrbResidualEvent
} = require("../src/gen4_residual_orb_event");

const {
    createStatusResidualEvents,
    resolveStatusResidualEvent
} = require("../src/gen4_residual_status_event");

const {
    createRecoveryResidualEvents,
    resolveRecoveryResidualEvent
} = require("../src/gen4_residual_recovery_event");

const {
    createBindingResidualEvents,
    resolveBindingResidualEvent
} = require("../src/gen4_residual_binding_event");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

const dex = Dex.mod("gen4");
const order = ["own", "enemy"];

const targets = [
    {
        name: "weather",
        events: [createWeatherResidualEvent()],
        resolve: resolveWeatherResidualEvent
    },
    {
        name: "held_item",
        events: createHeldItemResidualEvents(order),
        resolve: resolveHeldItemResidualEvent
    },
    {
        name: "orb",
        events: createOrbResidualEvents(order),
        resolve: resolveOrbResidualEvent
    },
    {
        name: "status",
        events: createStatusResidualEvents(order),
        resolve: resolveStatusResidualEvent
    },
    {
        name: "recovery",
        events: createRecoveryResidualEvents(order),
        resolve: resolveRecoveryResidualEvent
    },
    {
        name: "binding",
        events: createBindingResidualEvents(order),
        resolve: resolveBindingResidualEvent
    }
];

function pokemon(extra = {}) {
    return {
        species: "Blastoise",
        memberId: "own-1",
        currentHP: 90,
        maxHP: 154,
        baseMaxHP: 154,
        types: ["Water"],
        item: "",
        ability: "Torrent",
        nature: "Hardy",
        abilitySuppressed: false,
        itemSuppressed: false,
        embargo: false,
        gluttonyActive: false,
        status: "",
        toxicCounter: 0,
        sleepState: null,
        confused: false,
        confusionState: null,
        boosts: {
            atk: 0, def: 0, spa: 0,
            spd: 0, spe: 0,
            accuracy: 0, evasion: 0
        },
        focusEnergy: false,
        active: true,
        activeTurns: 2,
        fainted: false,
        volatiles: {},
        ...extra
    };
}

function fixture(extra = {}) {
    return {
        own: pokemon(extra),
        enemy: pokemon({
            memberId: "enemy-1"
        }),
        field: {
            weather: "sandstorm",
            weatherSuppressed: false
        }
    };
}

function checkedResolve(target, event, state) {
    const original = structuredClone(state);

    const result = target.resolve({
        event,
        state
    });

    assert.deepEqual(state, original);

    return result;
}

function compareWithNoItem(target, event, state) {
    const baseline = structuredClone(state);
    const originalItems = {};

    for (const side of order) {
        originalItems[side] = state[side].item;

        if (SUPPORTED_BERRIES.includes(
            baseline[side].item
        )) {
            baseline[side].item = "";
        }
    }

    const actual = checkedResolve(
        target, event, state
    );

    const expected = checkedResolve(
        target, event, baseline
    );

    assert.equal(
        actual.status,
        "evaluated",
        target.name + ":" +
            JSON.stringify(actual)
    );

    assert.equal(expected.status, "evaluated");

    assert.equal(
        actual.outcomes.length,
        expected.outcomes.length
    );

    for (let i = 0; i < actual.outcomes.length; i++) {
        const a = actual.outcomes[i];
        const b = expected.outcomes[i];

        assert.equal(a.probability, b.probability);

        const restored = structuredClone(b.state);

        for (const side of order) {
            restored[side].item = originalItems[side];
        }

        assert.deepEqual(a.state, restored);
    }
}

assert.equal(Array.isArray(SUPPORTED_BERRIES), true);

assert.deepEqual(
    [...SUPPORTED_BERRIES].sort(),
    [...SUPPORTED].sort()
);

assert.equal(SUPPORTED_BERRIES.length, 21);

let callbackChecks = 0;
let compatibility = 0;
let sideChecks = 0;
let thresholdChecks = 0;
let specialChecks = 0;
let unknownChecks = 0;
let suppressionChecks = 0;
let scheduleChecks = 0;

for (const item of SUPPORTED_BERRIES) {
    const data = dex.items.get(item);

    assert.equal(data.exists, true);
    assert.equal(data.isBerry, true);
    assert.ok(data.gen <= 4);

    const residualCallbacks = Object.keys(data)
        .filter(key =>
            /^on.*(Residual|Weather)/.test(key) &&
            typeof data[key] === "function"
        );

    assert.equal(residualCallbacks.length, 0);

    callbackChecks++;

    for (const target of targets) {
        const event = target.events[0];

        compareWithNoItem(
            target,
            event,
            fixture({item})
        );

        compatibility++;

        for (const side of order) {
            const state = fixture();

            state[side].item = item;

            for (const currentEvent of target.events) {
                compareWithNoItem(
                    target,
                    currentEvent,
                    state
                );

                sideChecks++;
            }
        }

        for (const hp of [1,30,77,78,90,154]) {
            compareWithNoItem(
                target,
                event,
                fixture({
                    item,
                    currentHP: hp
                })
            );

            thresholdChecks++;
        }
    }

    for (const target of targets.slice(0,3)) {
        for (const extra of [
            {itemSuppressed:true},
            {embargo:true},
            {ability:"Klutz"}
        ]) {
            compareWithNoItem(
                target,
                target.events[0],
                fixture({item,...extra})
            );

            suppressionChecks++;
        }
    }

    const state = fixture({
        item,
        status: "brn"
    });

    const original = structuredClone(state);

    const schedule = [
        ...targets[0].events,
        ...targets[1].events,
        ...targets[3].events,
        ...targets[2].events
    ];

    const result = evaluateResidualSchedule({
        ...state,
        ownBench: 0,
        enemyBench: 0,
        schedule,
        maxBranches: 4096
    }, ({event,state}) => {
        const target = targets.find(
            entry => entry.events.some(
                candidate => candidate.id === event.id
            )
        );

        assert.ok(target);

        return target.resolve({
            event,
            state
        });
    });

    assert.deepEqual(state, original);
    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 1);

    const branch = result.outcomes[0];

    assert.equal(branch.state.own.currentHP, 62);
    assert.equal(branch.state.enemy.currentHP, 81);
    assert.equal(branch.state.own.item, item);
    assert.equal(branch.classification, "ongoing");
    assert.equal(result.probabilitySum, 1);

    scheduleChecks++;
}

for (const target of targets.slice(0,3)) {
    for (const item of [
        "micleberry",
        "custapberry",
        "enigmaberry",
        "jabocaberry",
        "rowapberry"
    ]) {
        const result = checkedResolve(
            target,
            target.events[0],
            fixture({item})
        );

        assert.equal(result.status, "held");

        specialChecks++;
    }

    const result = checkedResolve(
        target,
        target.events[0],
        fixture({
            item: "unknownitem"
        })
    );

    assert.equal(result.status, "held");

    unknownChecks++;
}

assert.equal(callbackChecks, 21);
assert.equal(compatibility, 126);
assert.equal(sideChecks, 630);
assert.equal(thresholdChecks, 756);
assert.equal(specialChecks, 15);
assert.equal(unknownChecks, 3);
assert.equal(suppressionChecks, 189);
assert.equal(scheduleChecks, 21);

console.log("Standard berry definitions: 21/21 PASS");
console.log("Callback checks: 21/21 PASS");
console.log("Adapter compatibility: 126/126 PASS");
console.log("Side and event checks: 630/630 PASS");
console.log("HP threshold checks: 756/756 PASS");
console.log("Special berry holds: 15/15 PASS");
console.log("Unknown item holds: 3/3 PASS");
console.log("Suppression checks: 189/189 PASS");
console.log("Residual schedule checks: 21/21 PASS");
console.log("Item preservation: PASS");
console.log("Input immutability: PASS");
console.log("RESIDUAL_BERRY_COMPATIBILITY_TEST: PASS");
