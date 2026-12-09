"use strict";

const assert = require("node:assert/strict");

const {
    reconcileVolatileDamageAfterSwitch,
    reconcileVolatileDamageAfterFaint
} = require("../src/gen4_volatile_damage_lifecycle");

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

function pokemon(memberId, effects = true) {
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
        volatiles: effects ? {
            nightmare: {active: true},
            curse: {active: true},
            unrelated: {active: true}
        } : {
            unrelated: {active: true}
        },
        config: {
            curHP: 154,
            ability: "Torrent"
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

function setHP(pokemon, hp) {
    pokemon.currentHP = hp;
    pokemon.config.curHP = hp;
    pokemon.fainted = hp === 0;
}

function switchInput(
    side = "own",
    kind = "voluntary"
) {
    const before = state();

    if (kind === "replacement") {
        setHP(before[side], 0);
    }

    const after = structuredClone(before);

    after[side] = pokemon(side + "-2", false);

    return {
        before,
        after,
        side,
        switchKind: kind,
        switchConfirmed: true,
        volatileTransfer: kind === "baton_pass"
    };
}

function faintInput(side = "own") {
    const before = state();
    const after = structuredClone(before);

    setHP(after[side], 0);

    return {
        before,
        after,
        side,
        faintConfirmed: true
    };
}

function evaluated(result) {
    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 1);
    assert.equal(result.outcomes[0].probability, 1);

    return result.outcomes[0].state;
}

function held(result) {
    assert.equal(result.status, "held");
    assert.equal(typeof result.reason, "string");
}

for (const side of ["own", "enemy"]) {
    const opposite =
        side === "own" ? "enemy" : "own";

    for (const kind of [
        "voluntary",
        "forced",
        "replacement",
        "baton_pass"
    ]) {
        test(side + " " + kind, () => {
            const input = switchInput(side, kind);
            const original = structuredClone(input);

            const out = evaluated(
                reconcileVolatileDamageAfterSwitch(input)
            );

            assert.equal(
                out[side].volatiles.nightmare,
                undefined
            );

            assert.deepEqual(
                out[side].volatiles.curse,
                kind === "baton_pass"
                    ? {active: true}
                    : undefined
            );

            assert.deepEqual(
                out[side].volatiles.unrelated,
                {active: true}
            );

            assert.deepEqual(
                out[opposite],
                original.after[opposite]
            );

            assert.deepEqual(input, original);
        });
    }

    test(side + " faint cleanup", () => {
        const input = faintInput(side);
        const original = structuredClone(input);

        const out = evaluated(
            reconcileVolatileDamageAfterFaint(input)
        );

        assert.equal(out[side].currentHP, 0);
        assert.equal(out[side].fainted, true);

        assert.equal(
            out[side].volatiles.nightmare,
            undefined
        );

        assert.equal(
            out[side].volatiles.curse,
            undefined
        );

        assert.deepEqual(
            out[opposite],
            original.after[opposite]
        );

        assert.deepEqual(input, original);
    });

    test(side + " already transferred curse", () => {
        const input = switchInput(side, "baton_pass");

        input.after[side].volatiles.curse = {
            active: true
        };

        const out = evaluated(
            reconcileVolatileDamageAfterSwitch(input)
        );

        assert.deepEqual(
            out[side].volatiles.curse,
            {active: true}
        );
    });

    test(side + " baton without curse", () => {
        const input = switchInput(side, "baton_pass");

        delete input.before[side].volatiles.curse;

        const out = evaluated(
            reconcileVolatileDamageAfterSwitch(input)
        );

        assert.equal(
            out[side].volatiles.curse,
            undefined
        );
    });
}

test("curse metadata copied independently", () => {
    const input = switchInput("own", "baton_pass");

    input.before.own.volatiles.curse = {
        active: true,
        sourceMemberId: "enemy-1"
    };

    input.after.own.config.volatiles = {};

    const out = evaluated(
        reconcileVolatileDamageAfterSwitch(input)
    );

    assert.deepEqual(
        out.own.volatiles.curse,
        input.before.own.volatiles.curse
    );

    assert.deepEqual(
        out.own.config.volatiles.curse,
        out.own.volatiles.curse
    );

    assert.notEqual(
        out.own.volatiles.curse,
        input.before.own.volatiles.curse
    );
});

test("faint clears effect mirrors", () => {
    const input = faintInput();

    input.after.own.nightmare = true;
    input.after.own.config.curse = true;

    input.after.own.config.volatiles = {
        nightmare: {active: true},
        curse: {active: true},
        unrelated: {active: true}
    };

    const out = evaluated(
        reconcileVolatileDamageAfterFaint(input)
    );

    assert.equal(out.own.nightmare, undefined);
    assert.equal(out.own.config.curse, undefined);

    assert.deepEqual(
        out.own.config.volatiles,
        {unrelated: {active: true}}
    );
});

const invalidSwitches = [
    ["unconfirmed", i => {
        i.switchConfirmed = false;
    }],
    ["same member", i => {
        i.after.own.memberId = i.before.own.memberId;
    }],
    ["opposite identity", i => {
        i.after.enemy.memberId = "enemy-2";
    }],
    ["unknown kind", i => {
        i.switchKind = "unknown";
    }],
    ["unknown transfer", i => {
        i.volatileTransfer = null;
    }],
    ["unexpected transfer", i => {
        i.volatileTransfer = true;
    }],
    ["incoming fainted", i => {
        setHP(i.after.own, 0);
    }],
    ["incoming inactive", i => {
        i.after.own.active = false;
    }],
    ["outgoing fainted", i => {
        setHP(i.before.own, 0);
    }],
    ["outgoing inactive", i => {
        i.before.own.active = false;
    }],
    ["unknown effect", i => {
        i.before.own.volatiles.curse = "unknown";
    }],
    ["conflicting effect", i => {
        i.before.own.curse = false;
    }],
    ["incoming nightmare", i => {
        i.after.own.volatiles.nightmare = true;
    }],
    ["incoming curse", i => {
        i.after.own.volatiles.curse = true;
    }],
    ["unknown inventory", i => {
        i.before.own.volatilesKnown = false;
    }],
    ["invalid HP mirror", i => {
        i.after.own.config.curHP = 1;
    }],
    ["extra input key", i => {
        i.extra = true;
    }]
];

for (const [name, mutate] of invalidSwitches) {
    test("switch rejects " + name, () => {
        const input = switchInput();

        mutate(input);

        held(
            reconcileVolatileDamageAfterSwitch(input)
        );
    });
}

test("replacement requires fainted outgoing", () => {
    const input = switchInput("own", "replacement");

    setHP(input.before.own, 1);

    held(
        reconcileVolatileDamageAfterSwitch(input)
    );
});

test("baton requires confirmed transfer", () => {
    const input = switchInput("own", "baton_pass");

    input.volatileTransfer = false;

    held(
        reconcileVolatileDamageAfterSwitch(input)
    );
});

test("baton rejects unexpected incoming curse", () => {
    const input = switchInput("own", "baton_pass");

    delete input.before.own.volatiles.curse;

    input.after.own.volatiles.curse = true;

    held(
        reconcileVolatileDamageAfterSwitch(input)
    );
});

const invalidFaints = [
    ["unconfirmed", i => {
        i.faintConfirmed = false;
    }],
    ["different member", i => {
        i.after.own.memberId = "own-2";
    }],
    ["opposite identity", i => {
        i.after.enemy.memberId = "enemy-2";
    }],
    ["surviving target", i => {
        setHP(i.after.own, 1);
    }],
    ["already fainted", i => {
        setHP(i.before.own, 0);
    }],
    ["unknown effect", i => {
        i.after.own.volatiles.curse = "unknown";
    }],
    ["invalid fainted flag", i => {
        i.after.own.fainted = false;
    }]
];

for (const [name, mutate] of invalidFaints) {
    test("faint rejects " + name, () => {
        const input = faintInput();

        mutate(input);

        held(
            reconcileVolatileDamageAfterFaint(input)
        );
    });
}

let deterministic = 0;

for (let i = 0; i < 300; i++) {
    const side = i % 2 ? "own" : "enemy";

    const kinds = [
        "voluntary",
        "forced",
        "replacement",
        "baton_pass"
    ];

    const input = switchInput(
        side,
        kinds[i % kinds.length]
    );

    assert.deepEqual(
        reconcileVolatileDamageAfterSwitch(input),
        reconcileVolatileDamageAfterSwitch(input)
    );

    const faint = faintInput(side);

    assert.deepEqual(
        reconcileVolatileDamageAfterFaint(faint),
        reconcileVolatileDamageAfterFaint(faint)
    );

    deterministic++;
}

console.log(
    "Lifecycle core: " +
    passed + "/" + (passed + failed)
);

console.log(
    "Deterministic pairs: " + deterministic + "/300"
);

console.log("Failures: " + failed);

process.exitCode = failed === 0 ? 0 : 1;
