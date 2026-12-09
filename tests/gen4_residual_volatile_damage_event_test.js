"use strict";

const assert = require("node:assert/strict");

const {
    createVolatileDamageResidualEvents,
    resolveVolatileDamageResidualEvent,
    reconcileNightmareAfterStatusChange
} = require("../src/gen4_residual_volatile_damage_event");

const {
    evaluateResidualSchedule
} = require("../src/gen4_residual_scheduler");

const events = createVolatileDamageResidualEvents();

let passed = 0;
let failed = 0;

function test(name, callback) {
    try {
        callback();
        passed++;
    } catch (error) {
        failed++;
        console.error(
            "FAIL " + name + ": " + error.message
        );
    }
}

function pokemon(memberId) {
    return {
        memberId,
        species: "Blastoise",
        currentHP: 154,
        maxHP: 154,
        baseMaxHP: 154,
        ability: "Torrent",
        status: "slp",
        active: true,
        fainted: false,
        volatiles: {
            nightmare: {active: true},
            curse: {active: true}
        },
        config: {
            curHP: 154,
            ability: "Torrent",
            status: "slp"
        }
    };
}

function state() {
    return {
        own: pokemon("own-1"),
        enemy: pokemon("enemy-1"),
        field: {}
    };
}

function event(effect, side = "own") {
    return events.find(
        value => value.id ===
            effect + "_residual_" + side
    );
}

function setHP(p, hp) {
    p.currentHP = hp;
    p.config.curHP = hp;
    p.fainted = hp === 0;
}

function setAbility(p, ability) {
    p.ability = ability;
    p.config.ability = ability;
}

function setStatus(p, status) {
    p.status = status;
    p.config.status = status;
}

function resolve(s, effect, side = "own") {
    return resolveVolatileDamageResidualEvent({
        event: event(effect, side),
        state: s
    });
}

function evaluated(result) {
    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 1);
    assert.equal(result.outcomes[0].probability, 1);

    return result.outcomes[0].state;
}

function expectHeld(result) {
    assert.equal(result.status, "held");
    assert.equal(typeof result.reason, "string");
}

function cure(before, after, side = "own") {
    return reconcileNightmareAfterStatusChange({
        before,
        after,
        side,
        transitionConfirmed: true
    });
}

test("event definitions", () => {
    assert.equal(events.length, 4);
    assert.equal(new Set(
        events.map(e => e.id)
    ).size, 4);

    for (const e of events) {
        assert.equal(e.order, 10);
        assert.equal(e.mode, "individual");
        assert.equal(
            e.subOrder,
            e.id.startsWith("nightmare") ? 7 : 8
        );
    }
});

for (const effect of ["nightmare", "curse"]) {
    for (const side of ["own", "enemy"]) {
        test(effect + " damage " + side, () => {
            const s = state();
            const original = structuredClone(s);
            const out = evaluated(
                resolve(s, effect, side)
            );

            assert.equal(out[side].currentHP, 116);
            assert.equal(out[side].config.curHP, 116);
            assert.equal(out[side].fainted, false);
            assert.deepEqual(s, original);

            const opposite =
                side === "own" ? "enemy" : "own";

            assert.deepEqual(
                out[opposite],
                original[opposite]
            );
        });
    }

    test(effect + " magic guard", () => {
        const s = state();
        setAbility(s.own, "Magic Guard");

        assert.deepEqual(
            evaluated(resolve(s, effect)),
            s
        );
    });

    test(effect + " suppressed magic guard", () => {
        const s = state();
        setAbility(s.own, "Magic Guard");
        s.own.abilitySuppressed = true;

        assert.equal(
            evaluated(resolve(s, effect)).own.currentHP,
            116
        );
    });

    test(effect + " unknown ability", () => {
        const s = state();
        s.own.abilityKnown = false;
        expectHeld(resolve(s, effect));
    });

    test(effect + " conflicting suppression", () => {
        const s = state();
        s.own.abilitySuppressed = true;
        s.own.gastroacid = false;
        expectHeld(resolve(s, effect));
    });

    test(effect + " absent", () => {
        const s = state();
        delete s.own.volatiles[effect];

        assert.deepEqual(
            evaluated(resolve(s, effect)),
            s
        );
    });

    test(effect + " explicitly inactive", () => {
        const s = state();
        s.own.volatiles[effect] = {active: false};

        assert.deepEqual(
            evaluated(resolve(s, effect)),
            s
        );
    });

    test(effect + " unknown volatile", () => {
        const s = state();
        s.own.volatiles[effect] = "unknown";
        expectHeld(resolve(s, effect));
    });

    test(effect + " malformed volatile", () => {
        const s = state();
        s.own.volatiles[effect] = {};
        expectHeld(resolve(s, effect));
    });

    test(effect + " conflicting mirror", () => {
        const s = state();
        s.own[effect] = false;
        expectHeld(resolve(s, effect));
    });

    test(effect + " unknown base HP", () => {
        const s = state();
        delete s.own.baseMaxHP;
        expectHeld(resolve(s, effect));
    });

    test(effect + " fainted target", () => {
        const s = state();
        setHP(s.own, 0);

        assert.deepEqual(
            evaluated(resolve(s, effect)),
            s
        );
    });

    test(effect + " inactive target", () => {
        const s = state();
        s.own.active = false;

        assert.deepEqual(
            evaluated(resolve(s, effect)),
            s
        );
    });

    test(effect + " unknown active state", () => {
        const s = state();
        s.own.active = "unknown";
        expectHeld(resolve(s, effect));
    });

    test(effect + " lethal damage", () => {
        const s = state();
        setHP(s.own, 38);

        const out = evaluated(resolve(s, effect));

        assert.equal(out.own.currentHP, 0);
        assert.equal(out.own.config.curHP, 0);
        assert.equal(out.own.fainted, true);
    });

    test(effect + " source already fainted", () => {
        const s = state();
        setHP(s.enemy, 0);

        assert.equal(
            evaluated(resolve(s, effect)).own.currentHP,
            116
        );
    });
}

test("nightmare callback without sleep", () => {
    const s = state();
    setStatus(s.own, "");

    assert.equal(
        evaluated(resolve(s, "nightmare")).own.currentHP,
        116
    );
});

test("invalid event rejected", () => {
    const e = {
        ...event("nightmare"),
        subOrder: 8
    };

    expectHeld(
        resolveVolatileDamageResidualEvent({
            event: e,
            state: state()
        })
    );
});

test("invalid HP rejected", () => {
    const s = state();
    setHP(s.own, 155);
    expectHeld(resolve(s, "curse"));
});

test("conflicting HP mirror rejected", () => {
    const s = state();
    s.own.config.curHP = 100;
    expectHeld(resolve(s, "curse"));
});

test("unknown volatile inventory rejected", () => {
    const s = state();
    s.own.volatilesKnown = false;
    expectHeld(resolve(s, "curse"));
});

test("sleep cure removes nightmare only", () => {
    const before = state();
    const after = structuredClone(before);

    setStatus(after.own, "");

    const out = evaluated(cure(before, after));

    assert.equal(out.own.volatiles.nightmare, undefined);
    assert.deepEqual(
        out.own.volatiles.curse,
        {active: true}
    );

    assert.equal(
        after.own.volatiles.nightmare.active,
        true
    );
});

test("sleep cure clears all nightmare mirrors", () => {
    const before = state();

    before.own.nightmare = true;
    before.own.config.nightmare = true;
    before.own.config.volatiles = {
        nightmare: {active: true}
    };

    const after = structuredClone(before);
    setStatus(after.own, "");

    const out = evaluated(cure(before, after));

    assert.equal(out.own.nightmare, undefined);
    assert.equal(out.own.config.nightmare, undefined);
    assert.equal(
        out.own.config.volatiles.nightmare,
        undefined
    );
});

test("already removed nightmare", () => {
    const before = state();
    const after = structuredClone(before);

    setStatus(after.own, "");
    delete after.own.volatiles.nightmare;

    assert.deepEqual(
        evaluated(cure(before, after)),
        after
    );
});

test("sleep retained preserves nightmare", () => {
    const before = state();
    const after = structuredClone(before);

    assert.deepEqual(
        evaluated(cure(before, after)),
        after
    );
});

test("status conflict held", () => {
    const before = state();
    const after = structuredClone(before);

    after.own.status = "";

    expectHeld(cure(before, after));
});

test("different member held", () => {
    const before = state();
    const after = structuredClone(before);

    after.own.memberId = "own-2";
    setStatus(after.own, "");

    expectHeld(cure(before, after));
});

test("unconfirmed transition held", () => {
    expectHeld(
        reconcileNightmareAfterStatusChange({
            before: state(),
            after: state(),
            side: "own",
            transitionConfirmed: false
        })
    );
});

test("inconsistent awake nightmare held", () => {
    const before = state();
    setStatus(before.own, "");

    expectHeld(
        cure(before, structuredClone(before))
    );
});

test("fainted status transition held", () => {
    const before = state();
    const after = structuredClone(before);

    setHP(after.own, 0);

    expectHeld(cure(before, after));
});

test("scheduler both effects", () => {
    const s = state();

    const result = evaluateResidualSchedule({
        ...s,
        ownBench: 1,
        enemyBench: 1,
        schedule: [
            event("nightmare"),
            event("curse")
        ],
        maxBranches: 32
    }, resolveVolatileDamageResidualEvent);

    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 1);
    assert.equal(
        result.outcomes[0].state.own.currentHP,
        78
    );
});

test("scheduler lethal first effect", () => {
    const s = state();
    setHP(s.own, 38);

    const result = evaluateResidualSchedule({
        ...s,
        ownBench: 0,
        enemyBench: 0,
        schedule: [
            event("nightmare"),
            event("curse")
        ],
        maxBranches: 32
    }, resolveVolatileDamageResidualEvent);

    assert.equal(result.status, "evaluated");
    assert.equal(result.lossChance, 1);
    assert.equal(result.outcomes[0].state.own.currentHP, 0);
    assert.equal(
        result.outcomes[0].events.filter(
            e => e.resolverInvoked
        ).length,
        1
    );
});

test("both sides lethal curse own first", () => {
    const s = state();
    setHP(s.own, 38);
    setHP(s.enemy, 38);

    const result = evaluateResidualSchedule({
        ...s,
        ownBench: 0,
        enemyBench: 0,
        schedule: [
            event("curse", "own"),
            event("curse", "enemy")
        ],
        maxBranches: 32
    }, resolveVolatileDamageResidualEvent);

    assert.equal(result.status, "evaluated");
    assert.equal(result.lossChance, 1);
    assert.equal(result.outcomes[0].state.enemy.currentHP, 38);
});

test("both sides lethal curse enemy first", () => {
    const s = state();
    setHP(s.own, 38);
    setHP(s.enemy, 38);

    const result = evaluateResidualSchedule({
        ...s,
        ownBench: 0,
        enemyBench: 0,
        schedule: [
            event("curse", "enemy"),
            event("curse", "own")
        ],
        maxBranches: 32
    }, resolveVolatileDamageResidualEvent);

    assert.equal(result.status, "evaluated");
    assert.equal(result.winChance, 1);
    assert.equal(result.outcomes[0].state.own.currentHP, 38);
});

let hpChecks = 0;

for (const effect of ["nightmare", "curse"]) {
    for (let hp = 1; hp <= 714; hp++) {
        const s = state();

        s.own.maxHP = hp;
        s.own.baseMaxHP = hp;

        setHP(s.own, hp);

        const out = evaluated(resolve(s, effect));

        assert.equal(
            out.own.currentHP,
            Math.max(
                0,
                hp - Math.max(1, Math.floor(hp / 4))
            )
        );

        hpChecks++;
    }
}

let deterministic = 0;

for (let i = 0; i < 300; i++) {
    const s = state();
    const effect = i % 2 ? "curse" : "nightmare";

    setHP(s.own, (i % 154) + 1);

    assert.deepEqual(
        resolve(s, effect),
        resolve(s, effect)
    );

    deterministic++;
}

console.log(
    "Core tests: " + passed + "/" + (passed + failed)
);

console.log("HP boundary checks: " + hpChecks + "/1428");
console.log("Deterministic checks: " + deterministic + "/300");
console.log("Failures: " + failed);

process.exitCode = failed === 0 ? 0 : 1;
