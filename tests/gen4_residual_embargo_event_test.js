"use strict";

const assert = require("node:assert/strict");
const {Dex} = require("pokemon-showdown");

const {
    INITIAL_DURATION,
    createEmbargoResidualEvents,
    resolveEmbargoResidualEvent
} = require("../src/gen4_residual_embargo_event");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

const {
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
} = require("../src/gen4_residual_item_event");

const {
    createOrbResidualEvents,
    resolveOrbResidualEvent
} = require("../src/gen4_residual_orb_event");

const dex = Dex.mod("gen4");
const order = ["own","enemy"];

const events = createEmbargoResidualEvents(order);

let core = 0;
let durationChecks = 0;
let suppressionChecks = 0;
let schedulerChecks = 0;
let deterministicChecks = 0;

function test(name, callback) {
    try {
        callback();
        core++;
    } catch (error) {
        console.error("FAILED:",name);
        throw error;
    }
}

function pokemon(extra = {}) {
    return {
        species: "Blastoise",
        memberId: "own-1",
        currentHP: 60,
        maxHP: 154,
        baseMaxHP: 154,
        types: ["Water"],
        item: "sitrusberry",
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
            memberId: "enemy-1",
            item: "",
            currentHP: 154
        }),
        field: {
            weather: "none",
            weatherSuppressed: false
        }
    };
}

function active(duration, extra = {}) {
    return {
        embargo: true,
        volatiles: {
            embargo: {
                active: true,
                duration
            }
        },
        ...extra
    };
}

function evaluate(state, event = events[0]) {
    const original = structuredClone(state);

    const result = resolveEmbargoResidualEvent({
        event,
        state
    });

    assert.deepEqual(state,original);

    return result;
}

function next(state,event = events[0]) {
    const result = evaluate(state,event);

    assert.equal(
        result.status,
        "evaluated",
        JSON.stringify(result)
    );

    assert.equal(result.outcomes.length,1);
    assert.equal(result.outcomes[0].probability,1);

    return result.outcomes[0].state;
}

test("reference metadata",() => {
    const condition = dex.conditions.get("embargo");

    assert.equal(INITIAL_DURATION,5);
    assert.equal(condition.duration,5);
    assert.equal(condition.onResidualOrder,10);
    assert.equal(condition.onResidualSubOrder,18);
});

test("event construction",() => {
    assert.deepEqual(events,[
        {
            id:"embargo_residual_own",
            order:10,
            subOrder:18,
            mode:"individual",
            side:"own"
        },
        {
            id:"embargo_residual_enemy",
            order:10,
            subOrder:18,
            mode:"individual",
            side:"enemy"
        }
    ]);
});

test("reverse event order",() => {
    assert.deepEqual(
        createEmbargoResidualEvents(
            ["enemy","own"]
        ).map(event => event.side),
        ["enemy","own"]
    );
});

test("invalid orders",() => {
    for (const value of [
        null,[],["own"],["own","own"],
        ["own","other"]
    ]) {
        assert.throws(() =>
            createEmbargoResidualEvents(value)
        );
    }
});

test("inactive unchanged",() => {
    const state = fixture();

    assert.deepEqual(next(state),state);
});

test("duration decrement",() => {
    const state = fixture(active(5));
    const result = next(state);

    assert.equal(
        result.own.volatiles.embargo.duration,4
    );

    assert.equal(result.own.embargo,true);
});

test("expiration",() => {
    const result = next(fixture(active(1)));

    assert.equal(result.own.embargo,false);

    assert.equal(
        Object.hasOwn(result.own.volatiles,"embargo"),
        false
    );

    assert.equal(result.own.item,"sitrusberry");
    assert.equal(result.own.currentHP,60);
});

test("fainted skipped",() => {
    const state = fixture(active(1,{
        currentHP:0,
        fainted:true
    }));

    assert.deepEqual(next(state),state);
});

test("missing duration held",() => {
    const result = evaluate(fixture({
        embargo:true,
        volatiles:{}
    }));

    assert.equal(result.status,"held");
    assert.equal(
        result.reason,
        "embargo_duration_unknown"
    );
});

test("unknown activity held",() => {
    assert.equal(
        evaluate(fixture({
            embargo:null
        })).status,
        "held"
    );
});

test("boolean volatile held",() => {
    assert.equal(
        evaluate(fixture({
            embargo:true,
            volatiles:{embargo:true}
        })).status,
        "held"
    );
});

test("conflicting active state held",() => {
    assert.equal(
        evaluate(fixture(active(2,{
            embargo:false
        }))).reason,
        "embargo_state_conflict"
    );
});

test("conflicting inactive state held",() => {
    assert.equal(
        evaluate(fixture({
            embargo:true,
            volatiles:{
                embargo:{active:false}
            }
        })).reason,
        "embargo_state_conflict"
    );
});

test("invalid durations held",() => {
    for (const duration of [
        undefined,null,0,-1,6,1.5,"2"
    ]) {
        assert.equal(
            evaluate(
                fixture(active(duration))
            ).status,
            "held"
        );
    }
});

test("unknown volatile activity held",() => {
    assert.equal(
        evaluate(fixture({
            embargo:true,
            volatiles:{
                embargo:{
                    active:"unknown",
                    duration:2
                }
            }
        })).status,
        "held"
    );
});

test("invalid volatile container held",() => {
    assert.equal(
        evaluate(fixture({
            volatiles:[]
        })).status,
        "held"
    );
});

test("inactive volatile unchanged",() => {
    const state = fixture({
        volatiles:{
            embargo:{active:false}
        }
    });

    assert.deepEqual(next(state),state);
});

test("volatile only supported",() => {
    const state = fixture(active(2));

    delete state.own.embargo;

    const result = next(state);

    assert.equal(result.own.embargo,true);
    assert.equal(
        result.own.volatiles.embargo.duration,1
    );
});

test("unknown complete state held",() => {
    const state = fixture();

    delete state.own.embargo;
    delete state.own.volatiles;

    assert.equal(
        evaluate(state).status,
        "held"
    );
});

test("other volatile preserved",() => {
    const state = fixture(active(1));

    state.own.volatiles.ingrain = true;
    state.own.volatiles.confusion = {time:3};

    const result = next(state);

    assert.deepEqual(result.own.volatiles,{
        ingrain:true,
        confusion:{time:3}
    });
});

test("independent item suppression preserved",() => {
    const result = next(fixture(active(1,{
        itemSuppressed:true
    })));

    assert.equal(result.own.embargo,false);
    assert.equal(result.own.itemSuppressed,true);
});

test("Klutz preserved",() => {
    const result = next(fixture(active(1,{
        ability:"Klutz"
    })));

    assert.equal(result.own.ability,"Klutz");
    assert.equal(result.own.embargo,false);
});

test("ability suppression preserved",() => {
    const result = next(fixture(active(1,{
        ability:"Klutz",
        abilitySuppressed:true
    })));

    assert.equal(result.own.abilitySuppressed,true);
});

test("field unchanged",() => {
    const state = fixture(active(1));

    state.field.magicRoom = true;

    assert.deepEqual(
        next(state).field,
        state.field
    );
});

test("opponent unchanged",() => {
    const state = fixture(active(1));

    state.enemy = pokemon({
        memberId:"enemy-1",
        ...active(4)
    });

    assert.deepEqual(
        next(state).enemy,
        state.enemy
    );
});

test("enemy event",() => {
    const state = fixture();

    state.enemy = pokemon({
        memberId:"enemy-1",
        ...active(1)
    });

    const result = next(state,events[1]);

    assert.equal(result.enemy.embargo,false);
    assert.deepEqual(result.own,state.own);
});

test("invalid event held",() => {
    for (const event of [
        {...events[0],order:11},
        {...events[0],subOrder:17},
        {...events[0],mode:"atomic"},
        {...events[0],id:"unknown"},
        {...events[0],side:"other"}
    ]) {
        assert.equal(
            evaluate(fixture(),event).status,
            "held"
        );
    }
});

test("invalid HP held",() => {
    for (const hp of [-1,155,1.5,null]) {
        assert.equal(
            evaluate(fixture({
                currentHP:hp
            })).status,
            "held"
        );
    }
});

test("result independent of input",() => {
    const state = fixture(active(3));
    const result = next(state);

    result.own.volatiles.embargo.duration = 1;

    assert.equal(
        state.own.volatiles.embargo.duration,3
    );
});

test("repeated inactive event unchanged",() => {
    const state = next(fixture(active(1)));

    assert.deepEqual(next(state),state);
});

for (const side of order) {
    for (let duration = 1; duration <= 5; duration++) {
        const state = fixture();

        Object.assign(
            state[side],
            active(duration)
        );

        const event = events.find(
            value => value.side === side
        );

        let current = state;

        for (
            let remaining = duration;
            remaining >= 1;
            remaining--
        ) {
            current = next(current,event);

            assert.equal(
                current[side].embargo,
                remaining > 1
            );

            if (remaining > 1) {
                assert.equal(
                    current[side].volatiles
                        .embargo.duration,
                    remaining - 1
                );
            } else {
                assert.equal(
                    current[side].volatiles.embargo,
                    undefined
                );
            }

            durationChecks++;
        }
    }
}

for (const itemSuppressed of [false,true]) {
    for (const ability of ["Torrent","Klutz"]) {
        for (const abilitySuppressed of [false,true]) {
            for (const duration of [1,2,5]) {
                const state = fixture(active(duration,{
                    itemSuppressed,
                    ability,
                    abilitySuppressed
                }));

                const result = next(state);

                for (const key of [
                    "itemSuppressed",
                    "ability",
                    "abilitySuppressed",
                    "item",
                    "currentHP",
                    "status",
                    "boosts"
                ]) {
                    assert.deepEqual(
                        result.own[key],
                        state.own[key]
                    );
                }

                suppressionChecks++;
            }
        }
    }
}

const itemEvents = createHeldItemResidualEvents(order);
const orbEvents = createOrbResidualEvents(order);

const schedule = [
    ...itemEvents,
    ...events,
    ...orbEvents
];

function runSchedule(state,ownBench=0,enemyBench=0) {
    const original = structuredClone(state);

    const result = evaluateResidualSchedule({
        ...state,
        ownBench,
        enemyBench,
        schedule,
        maxBranches:4096
    }, ({event,state}) => {
        if (event.id.startsWith("held_item_residual_")) {
            return resolveHeldItemResidualEvent({
                event,state
            });
        }

        if (event.id.startsWith("embargo_residual_")) {
            return resolveEmbargoResidualEvent({
                event,state
            });
        }

        if (event.id.startsWith("orb_residual_")) {
            return resolveOrbResidualEvent({
                event,state
            });
        }

        throw new Error("Unexpected event");
    });

    assert.deepEqual(state,original);
    assert.equal(result.status,"evaluated");
    assert.equal(result.probabilitySum,1);
    assert.equal(result.outcomes.length,1);

    return result.outcomes[0];
}

for (const item of [
    "leftovers",
    "sitrusberry",
    "flameorb",
    "toxicorb"
]) {
    for (const duration of [1,2,5]) {
        for (const itemSuppressed of [false,true]) {
            const state = fixture(active(duration,{
                item,
                itemSuppressed
            }));

            const result = runSchedule(state);
            const own = result.state.own;

            assert.equal(own.currentHP,60);
            assert.equal(own.item,item);
            assert.equal(own.embargo,duration > 1);

            const expectedStatus =
                duration === 1 &&
                !itemSuppressed
                    ? item === "flameorb"
                        ? "brn"
                        : item === "toxicorb"
                            ? "tox"
                            : ""
                    : "";

            assert.equal(own.status,expectedStatus);

            assert.equal(
                own.itemSuppressed,
                itemSuppressed
            );

            assert.equal(
                result.classification,
                "ongoing"
            );

            schedulerChecks++;
        }
    }
}

for (let i = 0; i < 300; i++) {
    const state = fixture(active(
        (i % 5) + 1
    ));

    assert.deepEqual(
        evaluate(state),
        evaluate(state)
    );

    deterministicChecks++;
}

assert.equal(core,30);
assert.equal(durationChecks,30);
assert.equal(suppressionChecks,24);
assert.equal(schedulerChecks,24);
assert.equal(deterministicChecks,300);

console.log("Core tests: 30/30 PASS");
console.log("Duration transitions: 30/30 PASS");
console.log("Suppression preservation: 24/24 PASS");
console.log("Scheduler integration: 24/24 PASS");
console.log("Deterministic checks: 300/300 PASS");
console.log("Input immutability: PASS");
console.log("Berry consumption during residual: NONE");
console.log("EMBARGO_LIFECYCLE_TEST: PASS");
