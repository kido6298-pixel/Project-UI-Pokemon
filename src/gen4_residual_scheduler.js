"use strict";

const SIDES = Object.freeze(["own","enemy"]);
const EPSILON = 1e-9;

function exactKeys(value, allowed, label) {
    if (
        !value ||
        typeof value !== "object" ||
        Array.isArray(value)
    ) {
        throw new Error("Invalid " + label);
    }

    for (const key of Object.keys(value)) {
        if (!allowed.includes(key)) {
            throw new Error(
                "Unexpected " + label + " field: " + key
            );
        }
    }
}

function validatePokemon(p, label) {
    if (!p || typeof p !== "object" || Array.isArray(p)) {
        throw new Error("Invalid Pokemon: " + label);
    }

    if (
        !Number.isSafeInteger(p.currentHP) ||
        !Number.isSafeInteger(p.maxHP) ||
        p.maxHP < 1 ||
        p.maxHP > 714 ||
        p.currentHP < 0 ||
        p.currentHP > p.maxHP
    ) {
        throw new Error("Invalid HP: " + label);
    }
}

function validateBench(value, label) {
    if (value === null) return;

    if (
        !Number.isInteger(value) ||
        value < 0 ||
        value > 2
    ) {
        throw new Error("Invalid bench: " + label);
    }
}

function classify(state, ownBench, enemyBench) {
    const ownDead = state.own.currentHP === 0;
    const enemyDead = state.enemy.currentHP === 0;

    if (
        (ownDead && ownBench === null) ||
        (enemyDead && enemyBench === null)
    ) {
        return "unknown";
    }

    const ownOut = ownDead && ownBench === 0;
    const enemyOut = enemyDead && enemyBench === 0;

    if (ownOut && enemyOut) return "draw";
    if (ownOut) return "loss";
    if (enemyOut) return "win";

    return "ongoing";
}

function flags() {
    return {
        diagnosticOnly:true,
        executionAuthorized:false,
        formalEvidenceAuthorized:false,
        productionSelectionAuthorized:false,
        turnOutcomeCalculated:false,
        battleResultCalculated:false
    };
}

function held(reason) {
    return {
        status:"held",
        reason,
        outcomes:[],
        score:null,
        probabilitySum:null,
        residualScheduleCalculated:false,
        ...flags()
    };
}

function validateState(state, previous = null) {
    exactKeys(state,["own","enemy","field"],"state");

    for (const side of SIDES) {
        validatePokemon(state[side],side);

        if (previous) {
            if (
                state[side].maxHP !== previous[side].maxHP
            ) {
                throw new Error("Unexpected maxHP change");
            }

            if (
                previous[side].currentHP === 0 &&
                state[side].currentHP !== 0
            ) {
                throw new Error("Fainted Pokemon revived");
            }

            if (
                state[side].species !== previous[side].species
            ) {
                throw new Error("Unexpected species change");
            }
        }
    }

    if (
        !state.field ||
        typeof state.field !== "object" ||
        Array.isArray(state.field)
    ) {
        throw new Error("Invalid field");
    }
}

function validateSchedule(schedule, requireLegacyOrder = true) {
    if (
        !Array.isArray(schedule) ||
        schedule.length > 256
    ) {
        throw new Error("Invalid schedule");
    }

    const ids = new Set();

    for (const event of schedule) {
        exactKeys(
            event,
            ["id","order","subOrder","mode","side"],
            "event"
        );

        if (
            typeof event.id !== "string" ||
            !event.id ||
            ids.has(event.id)
        ) {
            throw new Error("Invalid event id");
        }

        ids.add(event.id);

        if (
            !Number.isSafeInteger(event.order) ||
            !Number.isSafeInteger(event.subOrder) ||
            event.order < 0 ||
            event.subOrder < 0
        ) {
            throw new Error("Invalid event priority");
        }

        if (!["individual","atomic"].includes(event.mode)) {
            throw new Error("Invalid event mode");
        }

        if (
            event.mode === "individual" &&
            !SIDES.includes(event.side)
        ) {
            throw new Error("Invalid individual side");
        }

        if (
            event.mode === "atomic" &&
            event.side !== null
        ) {
            throw new Error("Invalid atomic side");
        }
    }

    if (!requireLegacyOrder) return;

    for (let i = 1; i < schedule.length; i++) {
        const a = schedule[i-1];
        const b = schedule[i];

        if (
            a.order > b.order ||
            (
                a.order === b.order &&
                a.subOrder > b.subOrder
            )
        ) {
            throw new Error("Schedule is not ordered");
        }
    }
}

function validateResolution(result, previous) {
    if (
        !result ||
        typeof result !== "object"
    ) {
        throw new Error("Invalid resolver result");
    }

    if (
        result.status === "held" ||
        result.status === "unsupported"
    ) {
        return null;
    }

    exactKeys(
        result,
        ["status","outcomes"],
        "resolver result"
    );

    if (
        result.status !== "evaluated" ||
        !Array.isArray(result.outcomes) ||
        result.outcomes.length === 0
    ) {
        throw new Error("Invalid resolver outcomes");
    }

    let sum = 0;

    for (const outcome of result.outcomes) {
        exactKeys(
            outcome,
            ["state","probability","reason"],
            "resolver outcome"
        );

        validateState(outcome.state,previous);

        if (
            !Number.isFinite(outcome.probability) ||
            outcome.probability <= 0 ||
            outcome.probability > 1
        ) {
            throw new Error("Invalid outcome probability");
        }

        if (
            typeof outcome.reason !== "string" ||
            !outcome.reason
        ) {
            throw new Error("Invalid outcome reason");
        }

        sum += outcome.probability;
    }

    if (Math.abs(sum - 1) > EPSILON) {
        throw new Error("Resolver probability mismatch");
    }

    return result.outcomes;
}

function evaluateScheduleInternal(input, resolveEvent, requireLegacyOrder) {
    exactKeys(
        input,
        [
            "own","enemy","field",
            "ownBench","enemyBench",
            "schedule","maxBranches"
        ],
        "input"
    );

    if (typeof resolveEvent !== "function") {
        throw new Error("Missing resolver");
    }

    const ownBench = input.ownBench ?? null;
    const enemyBench = input.enemyBench ?? null;
    const maxBranches = input.maxBranches ?? 4096;

    validateBench(ownBench,"own");
    validateBench(enemyBench,"enemy");

    if (
        !Number.isSafeInteger(maxBranches) ||
        maxBranches < 1 ||
        maxBranches > 100000
    ) {
        throw new Error("Invalid branch budget");
    }

    const initial = structuredClone({
        own:input.own,
        enemy:input.enemy,
        field:input.field ?? {}
    });

    validateState(initial);

    const schedule = structuredClone(input.schedule);

    validateSchedule(schedule, requireLegacyOrder);

    let branches = [{
        state:initial,
        probability:1,
        classification:classify(
            initial,ownBench,enemyBench
        ),
        events:[]
    }];

    let generatedBranches = 0;

    if (branches[0].classification === "unknown") {
        return held("initial_party_count_unknown");
    }

    for (const event of schedule) {
        const next = [];

        for (const branch of branches) {
            if (branch.classification !== "ongoing") {
                next.push(branch);
                continue;
            }

            if (
                event.mode === "individual" &&
                branch.state[event.side].currentHP === 0
            ) {
                next.push({
                    ...branch,
                    events:[
                        ...branch.events,
                        {
                            id:event.id,
                            mode:event.mode,
                            side:event.side,
                            reason:"target_already_fainted",
                            resolverInvoked:false
                        }
                    ]
                });

                continue;
            }

            const result = resolveEvent({
                event:structuredClone(event),
                state:structuredClone(branch.state)
            });

            const outcomes = validateResolution(
                result,branch.state
            );

            if (outcomes === null) {
                return held(
                    "unresolved_event:" + event.id
                );
            }

            if (
                generatedBranches + outcomes.length >
                maxBranches
            ) {
                return held("branch_budget_exceeded");
            }

            generatedBranches += outcomes.length;

            for (const outcome of outcomes) {
                const state = structuredClone(outcome.state);

                const classification = classify(
                    state,ownBench,enemyBench
                );

                if (classification === "unknown") {
                    return held(
                        "party_count_unknown:" + event.id
                    );
                }

                const probability =
                    branch.probability *
                    outcome.probability;

                if (
                    !Number.isFinite(probability) ||
                    probability <= 0
                ) {
                    return held(
                        "branch_probability_underflow"
                    );
                }

                next.push({
                    state,
                    probability,
                    classification,
                    events:[
                        ...branch.events,
                        {
                            id:event.id,
                            mode:event.mode,
                            side:event.side,
                            reason:outcome.reason,
                            resolverInvoked:true,
                            beforeHP:{
                                own:branch.state.own.currentHP,
                                enemy:branch.state.enemy.currentHP
                            },
                            afterHP:{
                                own:state.own.currentHP,
                                enemy:state.enemy.currentHP
                            },
                            classification
                        }
                    ]
                });
            }
        }

        if (next.length > maxBranches) {
            return held("branch_budget_exceeded");
        }

        branches = next;
    }

    const probabilitySum = branches.reduce(
        (sum,b) => sum+b.probability,0
    );

    if (Math.abs(probabilitySum-1) > EPSILON) {
        throw new Error("Final probability mismatch");
    }

    const outcomes = branches.map(branch => ({
        ...branch,
        replacementRequired:{
            own:
                branch.classification === "ongoing" &&
                branch.state.own.currentHP === 0 &&
                ownBench > 0,
            enemy:
                branch.classification === "ongoing" &&
                branch.state.enemy.currentHP === 0 &&
                enemyBench > 0
        }
    }));

    function probabilityOf(classification) {
        return outcomes.reduce(
            (sum,o) => sum + (
                o.classification === classification
                    ? o.probability
                    : 0
            ),
            0
        );
    }

    function expectedHP(side) {
        return outcomes.reduce(
            (sum,o) =>
                sum +
                o.state[side].currentHP *
                o.probability,
            0
        );
    }

    return {
        status:"evaluated",
        mechanicsCoverage:"caller_supplied_residual_schedule",
        orderSource:requireLegacyOrder ? "caller_supplied" : "verified_handler_order",
        eventSource:"caller_supplied_resolver",
        outcomes,
        probabilitySum,
        expectedOwnHP:expectedHP("own"),
        expectedEnemyHP:expectedHP("enemy"),
        winChance:probabilityOf("win"),
        lossChance:probabilityOf("loss"),
        drawChance:probabilityOf("draw"),
        ongoingChance:probabilityOf("ongoing"),
        generatedBranches,
        maxBranches,
        residualScheduleCalculated:true,
        residualCalculated:false,
        ...flags()
    };
}

function evaluateResidualSchedule(input, resolveEvent) {
    return evaluateScheduleInternal(
        input,resolveEvent,true
    );
}

function evaluateHandlerOrderedResidualSchedule(
    input,resolveEvent
) {
    return require("./gen4_residual_ordered_schedule")
        .evaluateOrderedResidualSchedule(
            input,
            resolveEvent,
            (scheduleInput,resolver) =>
                evaluateScheduleInternal(
                    scheduleInput,resolver,false
                )
        );
}

module.exports = Object.freeze({
    evaluateResidualSchedule,
    evaluateHandlerOrderedResidualSchedule
});
