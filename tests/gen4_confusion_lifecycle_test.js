"use strict";

const assert = require("node:assert/strict");

const {
    INITIAL_COUNTERS,
    evaluateConfusionApplication,
    evaluateConfusionBeforeMove,
    evaluateConfusionUpdate,
    evaluateConfusionSwitchOut
} = require("../src/gen4_confusion_lifecycle");

let passed = 0;
let applicationChecks = 0;
let actionChecks = 0;
let durationChecks = 0;
let removalChecks = 0;

function state(overrides = {}) {
    return {
        currentHP: 154,
        ability: "Torrent",
        abilitySuppressed: false,
        confused: false,
        confusionState: null,
        ...overrides
    };
}

function active(time, overrides = {}) {
    return state({
        confused: true,
        confusionState: {time},
        ...overrides
    });
}

function application(target = state(), overrides = {}) {
    return {
        state: target,
        origin: "self",
        applicationBoundaryConfirmed: true,
        safeguard: false,
        externalApplicationBlocked: false,
        ...overrides
    };
}

function action(target) {
    return {
        state: target,
        confusionBoundaryReached: true
    };
}

function update(target) {
    return {
        state: target,
        updateBoundaryConfirmed: true
    };
}

function switchOut(target, overrides = {}) {
    return {
        state: target,
        switchConfirmed: true,
        volatileTransfer: false,
        ...overrides
    };
}

function check(name, callback) {
    try {
        callback();
        passed++;
    } catch (error) {
        error.message = name + ": " + error.message;
        throw error;
    }
}

function evaluate(fn, input) {
    const original = structuredClone(input);
    const output = fn(input);

    assert.deepEqual(input, original);
    assert.equal(output.diagnosticOnly, true);

    for (const key of [
        "liveStateMutationApplied",
        "selfDamageCalculated",
        "overallActionLegalityCalculated",
        "actionRestrictionOrderCalculated",
        "naturalTriggerTimingCalculated",
        "executionAuthorized",
        "formalEvidenceAuthorized",
        "productionSelectionAuthorized",
        "turnOutcomeCalculated",
        "battleResultCalculated"
    ]) {
        assert.equal(output[key], false);
    }

    if (output.status === "evaluated") {
        assert.ok(
            Math.abs(output.probabilitySum - 1) <
                1e-12
        );

        for (const branch of output.outcomes) {
            assert.equal(
                branch.state.currentHP,
                input.state.currentHP
            );

            assert.ok(branch.probability > 0);
        }
    } else {
        assert.equal(output.outcomes.length, 0);
    }

    return output;
}

function unchanged(output, target) {
    assert.equal(output.status, "evaluated");
    assert.equal(output.outcomes.length, 1);
    assert.equal(output.outcomes[0].probability, 1);
    assert.deepEqual(output.outcomes[0].state, target);
}

function removed(output) {
    assert.equal(output.status, "evaluated");
    assert.equal(output.outcomes.length, 1);

    const branch = output.outcomes[0];

    assert.equal(branch.state.confused, false);
    assert.equal(branch.state.confusionState, null);
    assert.equal(branch.confusionRemoved, true);

    removalChecks++;
}

check("initial distribution", () => {
    assert.deepEqual(INITIAL_COUNTERS, [2,3,4,5]);

    const output = evaluate(
        evaluateConfusionApplication,
        application()
    );

    assert.equal(output.status, "evaluated");
    assert.equal(output.outcomes.length, 4);

    for (let i = 0; i < 4; i++) {
        const branch = output.outcomes[i];

        assert.equal(branch.probability, 0.25);
        assert.equal(branch.state.confused, true);
        assert.equal(branch.confusionApplied, true);

        assert.equal(
            branch.state.confusionState.time,
            i + 2
        );

        durationChecks++;
    }
});

check("complete application context matrix", () => {
    for (const ability of [
        "Torrent",
        "Own Tempo",
        "Magic Guard"
    ]) {
        for (const abilitySuppressed of [false,true]) {
            for (const origin of ["self","opponent"]) {
                for (const safeguard of [false,true]) {
                    for (const blocked of [false,true]) {
                        const target = state({
                            ability,
                            abilitySuppressed
                        });

                        const output = evaluate(
                            evaluateConfusionApplication,
                            application(target, {
                                origin,
                                safeguard,
                                externalApplicationBlocked:
                                    blocked
                            })
                        );

                        const prevented =
                            (
                                ability === "Own Tempo" &&
                                !abilitySuppressed
                            ) ||
                            (
                                origin === "opponent" &&
                                safeguard
                            ) ||
                            blocked;

                        if (prevented) {
                            unchanged(output, target);
                        } else {
                            assert.equal(
                                output.outcomes.length,
                                4
                            );

                            assert.ok(
                                output.outcomes.every(
                                    branch =>
                                        branch.confusionApplied
                                )
                            );
                        }

                        applicationChecks++;
                    }
                }
            }
        }
    }

    assert.equal(applicationChecks, 48);
});

check("reapplication preserves counter", () => {
    for (let time = 1; time <= 5; time++) {
        const target = active(time);

        unchanged(
            evaluate(
                evaluateConfusionApplication,
                application(target)
            ),
            target
        );
    }
});

check("fainted target", () => {
    const target = state({currentHP: 0});

    unchanged(
        evaluate(
            evaluateConfusionApplication,
            application(target)
        ),
        target
    );
});

check("all before move counters", () => {
    for (let time = 1; time <= 5; time++) {
        const output = evaluate(
            evaluateConfusionBeforeMove,
            action(active(time))
        );

        if (time === 1) {
            removed(output);

            assert.equal(
                output.outcomes[0].confusionSelfHit,
                false
            );
        } else {
            assert.equal(output.outcomes.length, 2);

            for (const branch of output.outcomes) {
                assert.equal(branch.probability, 0.5);

                assert.equal(
                    branch.state.confusionState.time,
                    time - 1
                );
            }

            const normal = output.outcomes[0];
            const selfHit = output.outcomes[1];

            assert.equal(
                normal.actionBlockedByConfusion,
                false
            );

            assert.equal(
                selfHit.actionBlockedByConfusion,
                true
            );

            assert.equal(
                selfHit.confusionDamageRequired,
                true
            );

            assert.equal(
                selfHit.confusionDamageBasePower,
                40
            );
        }

        actionChecks++;
    }
});

check("complete duration paths", () => {
    for (const initial of INITIAL_COUNTERS) {
        let current = active(initial);
        let checks = 0;

        while (current.confused) {
            const output = evaluate(
                evaluateConfusionBeforeMove,
                action(current)
            );

            assert.equal(output.status, "evaluated");

            if (output.outcomes.length === 2) {
                checks++;
            }

            current = output.outcomes[0].state;
        }

        assert.equal(checks, initial - 1);
        assert.equal(current.confusionState, null);
    }
});

check("not confused before move", () => {
    const target = state();

    unchanged(
        evaluate(
            evaluateConfusionBeforeMove,
            action(target)
        ),
        target
    );
});

check("fainted before move", () => {
    const target = active(3, {currentHP: 0});

    unchanged(
        evaluate(
            evaluateConfusionBeforeMove,
            action(target)
        ),
        target
    );
});

check("unconfirmed action boundary held", () => {
    const output = evaluate(
        evaluateConfusionBeforeMove,
        {
            state: active(3),
            confusionBoundaryReached: false
        }
    );

    assert.equal(output.status, "held");
});

check("Own Tempo ordering held", () => {
    const output = evaluate(
        evaluateConfusionBeforeMove,
        action(active(3, {
            ability: "Own Tempo"
        }))
    );

    assert.equal(output.status, "held");
});

check("suppressed Own Tempo action", () => {
    const output = evaluate(
        evaluateConfusionBeforeMove,
        action(active(3, {
            ability: "Own Tempo",
            abilitySuppressed: true
        }))
    );

    assert.equal(output.outcomes.length, 2);
});

check("Own Tempo update removal", () => {
    for (let time = 1; time <= 5; time++) {
        removed(evaluate(
            evaluateConfusionUpdate,
            update(active(time, {
                ability: "Own Tempo"
            }))
        ));
    }
});

check("suppressed Own Tempo update", () => {
    const target = active(3, {
        ability: "Own Tempo",
        abilitySuppressed: true
    });

    unchanged(
        evaluate(
            evaluateConfusionUpdate,
            update(target)
        ),
        target
    );
});

check("ordinary ability update", () => {
    const target = active(3);

    unchanged(
        evaluate(
            evaluateConfusionUpdate,
            update(target)
        ),
        target
    );
});

check("ordinary switch removal", () => {
    for (let time = 1; time <= 5; time++) {
        removed(evaluate(
            evaluateConfusionSwitchOut,
            switchOut(active(time))
        ));
    }
});

check("ordinary switch without confusion", () => {
    const target = state();

    unchanged(
        evaluate(
            evaluateConfusionSwitchOut,
            switchOut(target)
        ),
        target
    );
});

check("volatile transfer held", () => {
    for (const volatileTransfer of [true,null]) {
        const output = evaluate(
            evaluateConfusionSwitchOut,
            switchOut(active(3), {
                volatileTransfer
            })
        );

        assert.equal(output.status, "held");
    }
});

check("unconfirmed switch held", () => {
    const output = evaluate(
        evaluateConfusionSwitchOut,
        switchOut(active(3), {
            switchConfirmed: false
        })
    );

    assert.equal(output.status, "held");
});

check("unconfirmed application held", () => {
    const output = evaluate(
        evaluateConfusionApplication,
        application(state(), {
            applicationBoundaryConfirmed: false
        })
    );

    assert.equal(output.status, "held");
});

check("unconfirmed update held", () => {
    const output = evaluate(
        evaluateConfusionUpdate,
        {
            state: active(3),
            updateBoundaryConfirmed: false
        }
    );

    assert.equal(output.status, "held");
});

check("unknown external context held", () => {
    for (const overrides of [
        {origin: "unknown"},
        {safeguard: null},
        {externalApplicationBlocked: null}
    ]) {
        assert.equal(
            evaluate(
                evaluateConfusionApplication,
                application(state(), overrides)
            ).status,
            "held"
        );
    }
});

check("invalid state held", () => {
    for (const target of [
        state({currentHP: -1}),
        state({currentHP: 715}),
        state({ability: "unknown"}),
        state({ability: "Contrary"}),
        state({abilitySuppressed: null}),
        state({confused: true}),
        state({confusionState: {time: 2}}),
        active(0),
        active(6),
        active(2.5),
        active(2, {
            confusionState: {
                time: 2,
                unknown: true
            }
        }),
        state({unknown: true})
    ]) {
        assert.equal(
            evaluate(
                evaluateConfusionApplication,
                application(target)
            ).status,
            "held"
        );
    }
});

check("branch independence", () => {
    const output = evaluate(
        evaluateConfusionApplication,
        application()
    );

    output.outcomes[0].state.confusionState.time = 1;

    assert.equal(
        output.outcomes[1].state.confusionState.time,
        3
    );

    const actionOutput = evaluate(
        evaluateConfusionBeforeMove,
        action(active(4))
    );

    actionOutput.outcomes[0].state.confusionState.time = 1;

    assert.equal(
        actionOutput.outcomes[1].state.confusionState.time,
        3
    );
});

check("deterministic transitions", () => {
    for (let i = 0; i < 300; i++) {
        const target = active(i % 5 + 1);

        const input = action(target);

        assert.deepEqual(
            evaluate(
                evaluateConfusionBeforeMove,
                input
            ),
            evaluate(
                evaluateConfusionBeforeMove,
                input
            )
        );
    }
});

assert.equal(durationChecks, 4);
assert.equal(applicationChecks, 48);
assert.equal(actionChecks, 5);
assert.equal(removalChecks, 11);

console.log("Core tests passed: " + passed);
console.log("Initial duration branches: 4/4 PASS");
console.log("Application matrix: 48/48 PASS");
console.log("Action counter checks: 5/5 PASS");
console.log("Removal checks: 11/11 PASS");
console.log("Deterministic checks: 300/300 PASS");
console.log("CONFUSION_LIFECYCLE_TEST: PASS");
