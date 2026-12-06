"use strict";

const assert = require("node:assert/strict");

const {
    evaluateBerryUpdateBoundary
} = require("../src/gen4_berry_update_boundary");

let core = 0;

function pokemon(extra = {}) {
    return {
        currentHP: 71,
        maxHP: 154,
        baseMaxHP: 154,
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
            atk: 0,
            def: 0,
            spa: 0,
            spd: 0,
            spe: 0,
            accuracy: 0,
            evasion: 0
        },
        focusEnergy: false,
        ...extra
    };
}

function input(extra = {}) {
    return {
        state: {
            own: pokemon(),
            enemy: pokemon()
        },
        phase: "after_residual",
        boundaryConfirmed: true,
        ownBench: 0,
        enemyBench: 0,
        speeds: {
            own: 100,
            enemy: 90
        },
        controls: {
            own: {
                externalConsumptionBlocked: false,
                externalBoostInteraction: false
            },
            enemy: {
                externalConsumptionBlocked: false,
                externalBoostInteraction: false
            }
        },
        maxBranches: 4096,
        ...extra
    };
}

function evaluate(request) {
    const original = structuredClone(request);

    const result =
        evaluateBerryUpdateBoundary(request);

    assert.deepEqual(request, original);

    assert.equal(result.diagnosticOnly, true);

    for (const key of [
        "liveStateMutationApplied",
        "executionAuthorized",
        "formalEvidenceAuthorized",
        "productionSelectionAuthorized",
        "naturalTriggerTimingCalculated",
        "residualCalculated",
        "turnOutcomeCalculated",
        "battleResultCalculated"
    ]) {
        assert.equal(result[key], false);
    }

    if (result.status === "evaluated") {
        assert.equal(
            result.updateBoundaryCalculated,
            true
        );

        assert.ok(
            Math.abs(result.probabilitySum - 1)
                < 1e-12
        );
    } else {
        assert.equal(result.outcomes.length, 0);
    }

    return result;
}

function check(name, fn) {
    try {
        fn();
        core++;
    } catch (error) {
        error.message =
            name + ": " + error.message;

        throw error;
    }
}

function single(request) {
    const result = evaluate(request);

    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 1);

    return result.outcomes[0];
}

check("own faster", () => {
    const branch = single(input());

    assert.deepEqual(
        branch.order,
        ["own", "enemy"]
    );

    assert.equal(branch.state.own.currentHP, 109);
    assert.equal(branch.state.enemy.currentHP, 109);
    assert.equal(branch.state.own.item, "");
    assert.equal(branch.state.enemy.item, "");

    assert.deepEqual(
        branch.events.map(event => event.side),
        ["own", "enemy"]
    );
});

check("enemy faster", () => {
    const branch = single(input({
        speeds: {
            own: 90,
            enemy: 100
        }
    }));

    assert.deepEqual(
        branch.order,
        ["enemy", "own"]
    );
});

check("equal speed", () => {
    const result = evaluate(input({
        speeds: {
            own: 100,
            enemy: 100
        }
    }));

    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 2);

    assert.deepEqual(
        result.outcomes.map(
            branch => branch.order
        ),
        [
            ["own", "enemy"],
            ["enemy", "own"]
        ]
    );

    for (const branch of result.outcomes) {
        assert.equal(branch.probability, 0.5);
        assert.equal(branch.state.own.currentHP, 109);
        assert.equal(branch.state.enemy.currentHP, 109);
    }
});

check("before residual boundary", () => {
    const branch = single(input({
        phase: "before_residual"
    }));

    assert.ok(branch.events.every(
        event => event.phase === "before_residual"
    ));
});

check("after action boundary", () => {
    const branch = single(input({
        phase: "after_action"
    }));

    assert.ok(branch.events.every(
        event => event.phase === "after_action"
    ));
});

check("inside residual rejected", () => {
    const result = evaluate(input({
        phase: "inside_residual"
    }));

    assert.equal(result.status, "held");
});

check("unconfirmed boundary", () => {
    const result = evaluate(input({
        boundaryConfirmed: false
    }));

    assert.equal(result.status, "held");
});

check("threshold recovered", () => {
    const request = input();

    request.state.own.currentHP = 80;

    const branch = single(request);

    assert.equal(branch.state.own.currentHP, 80);
    assert.equal(branch.state.own.item, "sitrusberry");
    assert.equal(branch.events[0].itemConsumed, false);
});

check("lethal terminal prevents all updates", () => {
    const request = input();

    request.state.own.currentHP = 0;

    const branch = single(request);

    assert.equal(branch.classification, "loss");
    assert.equal(branch.events.length, 0);
    assert.deepEqual(branch.state, request.state);
});

check("enemy terminal prevents all updates", () => {
    const request = input();

    request.state.enemy.currentHP = 0;

    const branch = single(request);

    assert.equal(branch.classification, "win");
    assert.equal(branch.events.length, 0);
});

check("double final faint", () => {
    const request = input();

    request.state.own.currentHP = 0;
    request.state.enemy.currentHP = 0;

    const branch = single(request);

    assert.equal(branch.classification, "draw");
    assert.equal(branch.events.length, 0);
});

check("fainted holder with reserve", () => {
    const request = input({
        ownBench: 1
    });

    request.state.own.currentHP = 0;

    const branch = single(request);

    assert.equal(branch.classification, "ongoing");
    assert.equal(branch.replacementRequired.own, true);
    assert.equal(branch.replacementRequired.enemy, false);

    assert.equal(branch.state.own.item, "sitrusberry");
    assert.equal(branch.state.enemy.item, "");
    assert.deepEqual(branch.order, ["enemy"]);
});

check("unknown reserve held", () => {
    const request = input({
        ownBench: null
    });

    request.state.own.currentHP = 0;

    assert.equal(
        evaluate(request).reason,
        "remaining_party_unresolved"
    );
});

check("living unknown reserve accepted", () => {
    const branch = single(input({
        ownBench: null,
        enemyBench: null
    }));

    assert.equal(branch.classification, "ongoing");
});

check("embargo remains", () => {
    const request = input();

    request.state.own.embargo = true;

    const branch = single(request);

    assert.equal(branch.state.own.currentHP, 71);
    assert.equal(branch.state.own.item, "sitrusberry");
});

check("embargo already expired", () => {
    const request = input();

    request.state.own.embargo = false;

    const branch = single(request);

    assert.equal(branch.state.own.currentHP, 109);
    assert.equal(branch.state.own.item, "");
});

check("external consumption blocked", () => {
    const request = input();

    request.controls.own.externalConsumptionBlocked =
        true;

    const branch = single(request);

    assert.equal(branch.state.own.item, "sitrusberry");
    assert.equal(branch.state.enemy.item, "");
});

check("unknown external control held", () => {
    const request = input();

    request.controls.own.externalConsumptionBlocked =
        null;

    assert.equal(evaluate(request).status, "held");
});

check("unknown effective speed held", () => {
    const request = input();

    request.speeds.own = null;

    assert.equal(
        evaluate(request).reason,
        "effective_speed_unresolved"
    );
});

check("flavor confusion four branches", () => {
    const request = input();

    request.state.own = pokemon({
        item: "figyberry",
        nature: "Modest",
        currentHP: 30
    });

    const result = evaluate(request);

    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 4);

    assert.deepEqual(
        result.outcomes.map(
            branch =>
                branch.state.own.confusionState.time
        ),
        [2,3,4,5]
    );

    for (const branch of result.outcomes) {
        assert.equal(branch.probability, 0.25);
        assert.equal(branch.state.own.currentHP, 49);
        assert.equal(branch.state.own.item, "");
    }
});

check("dual flavor and speed tie", () => {
    const request = input({
        speeds: {
            own: 100,
            enemy: 100
        }
    });

    request.state.own = pokemon({
        item: "figyberry",
        nature: "Modest",
        currentHP: 30
    });

    request.state.enemy = pokemon({
        item: "wikiberry",
        nature: "Adamant",
        currentHP: 30
    });

    const result = evaluate(request);

    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 32);

    for (const branch of result.outcomes) {
        assert.equal(branch.probability, 1 / 32);
        assert.equal(branch.state.own.confused, true);
        assert.equal(branch.state.enemy.confused, true);
        assert.equal(branch.state.own.item, "");
        assert.equal(branch.state.enemy.item, "");
    }
});

check("dual Starf and speed tie", () => {
    const request = input({
        speeds: {
            own: 100,
            enemy: 100
        }
    });

    request.state.own = pokemon({
        item: "starfberry",
        currentHP: 30
    });

    request.state.enemy = pokemon({
        item: "starfberry",
        currentHP: 30
    });

    const result = evaluate(request);

    assert.equal(result.status, "evaluated");
    assert.equal(result.outcomes.length, 50);

    for (const branch of result.outcomes) {
        assert.ok(
            Math.abs(branch.probability - 0.02)
                < 1e-12
        );

        assert.equal(branch.state.own.item, "");
        assert.equal(branch.state.enemy.item, "");
    }
});

check("special berry held", () => {
    const request = input();

    request.state.own.item = "custapberry";

    assert.equal(evaluate(request).status, "held");
});

check("branch budget held", () => {
    const request = input({
        maxBranches: 1
    });

    assert.equal(
        evaluate(request).reason,
        "branch_budget_exceeded"
    );
});

check("repeated update does not consume twice", () => {
    const first = single(input());

    const second = single(input({
        state: first.state
    }));

    assert.deepEqual(first.state, second.state);

    assert.ok(second.events.every(
        event => event.itemConsumed === false
    ));
});

check("status berry transition", () => {
    const request = input();

    request.state.own = pokemon({
        item: "lumberry",
        status: "tox",
        toxicCounter: 4
    });

    const branch = single(request);

    assert.equal(branch.state.own.status, "");
    assert.equal(branch.state.own.toxicCounter, 0);
    assert.equal(branch.state.own.item, "");
});

check("branch independence", () => {
    const result = evaluate(input({
        speeds: {
            own: 100,
            enemy: 100
        }
    }));

    result.outcomes[0].state.own.boosts.atk = 6;

    assert.equal(
        result.outcomes[1].state.own.boosts.atk,
        0
    );
});

check("invalid HP rejected", () => {
    const request = input();

    request.state.own.currentHP = 155;

    assert.equal(evaluate(request).status, "held");
});

check("deterministic transitions", () => {
    for (let i = 0; i < 300; i++) {
        const request = input();

        request.state.own.currentHP =
            i % 154 + 1;

        request.state.enemy.currentHP =
            (i * 7) % 154 + 1;

        request.speeds.own =
            80 + i % 3;

        request.speeds.enemy = 81;

        assert.deepEqual(
            evaluate(request),
            evaluate(request)
        );
    }
});

assert.equal(core, 29);

console.log("Core tests: 29/29 PASS");
console.log("Dual flavor branches: 32/32 PASS");
console.log("Dual Starf branches: 50/50 PASS");
console.log("Deterministic checks: 300/300 PASS");
console.log("BERRY_UPDATE_BOUNDARY_TEST: PASS");
