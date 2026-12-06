"use strict";

const {
    evaluateResidualSchedule
} = require("./gen4_residual_scheduler");

const {
    evaluateBerryUpdateBoundary
} = require("./gen4_berry_update_boundary");

const {
    projectBerryState,
    applyBerryState
} = require("./gen4_residual_update_projection");

const {
    createWeatherResidualEvent,
    resolveWeatherResidualEvent
} = require("./gen4_residual_weather_event");

const {
    createRecoveryResidualEvents,
    resolveRecoveryResidualEvent
} = require("./gen4_residual_recovery_event");

const {
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
} = require("./gen4_residual_item_event");

const {
    createStatusResidualEvents,
    resolveStatusResidualEvent
} = require("./gen4_residual_status_event");

const {
    createBindingResidualEvents,
    resolveBindingResidualEvent
} = require("./gen4_residual_binding_event");

const {
    createEmbargoResidualEvents,
    resolveEmbargoResidualEvent
} = require("./gen4_residual_embargo_event");

const {
    createOrbResidualEvents,
    resolveOrbResidualEvent
} = require("./gen4_residual_orb_event");

const SIDES = ["own","enemy"];

const FLAGS = Object.freeze({
    diagnosticOnly:true,
    liveStateMutationApplied:false,
    executionAuthorized:false,
    formalEvidenceAuthorized:false,
    productionSelectionAuthorized:false,
    naturalTriggerTimingCalculated:false,
    effectiveSpeedCalculated:false,
    residualCalculated:false,
    turnOutcomeCalculated:false,
    battleResultCalculated:false
});

function record(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function exactKeys(value,keys) {
    return record(value) &&
        Object.keys(value).length === keys.length &&
        keys.every(key => Object.hasOwn(value,key));
}

function held(reason,detail = null) {
    return {
        status:"held",
        reason,
        detail,
        outcomes:[],
        probabilitySum:0,
        integrationCalculated:false,
        ...FLAGS
    };
}

function validBench(value) {
    return value === null ||
        (
            Number.isInteger(value) &&
            value >= 0 &&
            value <= 2
        );
}

function classify(state,input) {
    const ownDead = state.own.currentHP === 0;
    const enemyDead = state.enemy.currentHP === 0;

    if (
        (ownDead && input.ownBench === null) ||
        (enemyDead && input.enemyBench === null)
    ) {
        return "unknown";
    }

    const ownRemaining =
        !ownDead || input.ownBench > 0;

    const enemyRemaining =
        !enemyDead || input.enemyBench > 0;

    if (!ownRemaining && !enemyRemaining) {
        return "draw";
    }

    if (!ownRemaining) return "loss";
    if (!enemyRemaining) return "win";

    return "ongoing";
}

function createSchedule(order) {
    const entries = [
        [
            [createWeatherResidualEvent()],
            resolveWeatherResidualEvent
        ],
        [
            createRecoveryResidualEvents(order),
            resolveRecoveryResidualEvent
        ],
        [
            createHeldItemResidualEvents(order),
            resolveHeldItemResidualEvent
        ],
        [
            createStatusResidualEvents(order),
            resolveStatusResidualEvent
        ],
        [
            createBindingResidualEvents(order),
            resolveBindingResidualEvent
        ],
        [
            createEmbargoResidualEvents(order),
            resolveEmbargoResidualEvent
        ],
        [
            createOrbResidualEvents(order),
            resolveOrbResidualEvent
        ]
    ];

    const schedule = [];
    const resolvers = new Map();

    for (const [events,resolver] of entries) {
        for (const event of events) {
            if (resolvers.has(event.id)) {
                throw new Error("Duplicate residual event");
            }

            schedule.push(event);
            resolvers.set(event.id,resolver);
        }
    }

    schedule.sort(
        (a,b) =>
            a.order-b.order ||
            a.subOrder-b.subOrder
    );

    return {
        schedule,
        resolve(args) {
            const resolver = resolvers.get(
                args.event.id
            );

            if (!resolver) {
                return held("unknown_residual_event");
            }

            return resolver(args);
        }
    };
}

function speedEvidenceChanged(before,after) {
    for (const side of SIDES) {
        const a = before[side];
        const b = after[side];

        if (b.currentHP === 0) continue;

        if (
            a.boosts.spe !== b.boosts.spe ||
            a.status !== b.status ||
            a.item !== b.item ||
            a.embargo !== b.embargo ||
            a.ability !== b.ability ||
            a.abilitySuppressed !==
                b.abilitySuppressed ||
            a.itemSuppressed !==
                b.itemSuppressed
        ) {
            return true;
        }
    }

    return false;
}

function evaluateResidualUpdateIntegration(input) {
    if (!exactKeys(input,[
        "state",
        "ownBench",
        "enemyBench",
        "residualOrder",
        "speeds",
        "controls",
        "boundariesConfirmed",
        "coverageConfirmed",
        "maxBranches"
    ])) {
        return held("invalid_input");
    }

    if (
        input.boundariesConfirmed !== true ||
        input.coverageConfirmed !== true
    ) {
        return held("integration_scope_unconfirmed");
    }

    if (
        !exactKeys(input.state,[
            "own","enemy","field"
        ]) ||
        !record(input.state.field)
    ) {
        return held("invalid_state");
    }

    if (
        !validBench(input.ownBench) ||
        !validBench(input.enemyBench)
    ) {
        return held("invalid_bench");
    }

    if (
        !Array.isArray(input.residualOrder) ||
        input.residualOrder.length !== 2 ||
        !SIDES.every(
            side => input.residualOrder.includes(side)
        )
    ) {
        return held("residual_order_unresolved");
    }

    if (
        !exactKeys(input.speeds,[
            "before_residual",
            "after_residual"
        ]) ||
        !exactKeys(input.controls,[
            "before_residual",
            "after_residual"
        ])
    ) {
        return held("invalid_phase_controls");
    }

    if (
        !Number.isSafeInteger(input.maxBranches) ||
        input.maxBranches < 1 ||
        input.maxBranches > 100000
    ) {
        return held("invalid_branch_budget");
    }

    const initial = structuredClone(input.state);

    for (const side of SIDES) {
        const projected = projectBerryState(
            initial[side]
        );

        if (projected.status !== "evaluated") {
            return held(
                "initial_projection_held",
                {side,result:projected}
            );
        }
    }

    const initialClass = classify(initial,input);

    if (initialClass === "unknown") {
        return held("remaining_party_unresolved");
    }

    const dispatcher = createSchedule(
        input.residualOrder
    );

    let generatedBranches = 1;

    let branches = [{
        state:initial,
        probability:1,
        classification:initialClass,
        phases:[]
    }];

    function charge(count) {
        if (
            !Number.isSafeInteger(count) ||
            count < 0
        ) {
            return false;
        }

        generatedBranches += count;

        return generatedBranches <=
            input.maxBranches;
    }

    function runUpdate(branch,phase) {
        const projected = {};

        for (const side of SIDES) {
            const result = projectBerryState(
                branch.state[side]
            );

            if (result.status !== "evaluated") {
                return held(
                    "update_projection_held",
                    {phase,side,result}
                );
            }

            projected[side] = result.state;
        }

        const remaining =
            input.maxBranches-generatedBranches;

        if (remaining < 1) {
            return held("branch_budget_exceeded");
        }

        const result = evaluateBerryUpdateBoundary({
            state:projected,
            phase,
            boundaryConfirmed:true,
            ownBench:input.ownBench,
            enemyBench:input.enemyBench,
            speeds:input.speeds[phase],
            controls:input.controls[phase],
            maxBranches:remaining
        });

        if (result.status !== "evaluated") {
            return held(
                "berry_update_held",
                {phase,result}
            );
        }

        if (!charge(result.generatedBranches)) {
            return held("branch_budget_exceeded");
        }

        const outcomes = [];

        for (const outcome of result.outcomes) {
            const next = structuredClone(
                branch.state
            );

            for (const side of SIDES) {
                const applied = applyBerryState(
                    next[side],
                    outcome.state[side]
                );

                if (applied.status !== "evaluated") {
                    return held(
                        "reverse_projection_held",
                        {phase,side,result:applied}
                    );
                }

                next[side] = applied.state;
            }

            const classification = classify(
                next,input
            );

            if (
                classification === "unknown" ||
                classification !==
                    outcome.classification
            ) {
                return held(
                    "classification_conflict",
                    phase
                );
            }

            outcomes.push({
                state:next,
                probability:
                    branch.probability *
                    outcome.probability,
                classification,
                phases:[
                    ...branch.phases,
                    {
                        phase,
                        order:outcome.order,
                        events:outcome.events
                    }
                ]
            });
        }

        return {
            status:"evaluated",
            outcomes
        };
    }

    function runResidual(branch) {
        const remaining =
            input.maxBranches-generatedBranches;

        if (remaining < 1) {
            return held("branch_budget_exceeded");
        }

        const result = evaluateResidualSchedule({
            own:branch.state.own,
            enemy:branch.state.enemy,
            field:branch.state.field,
            ownBench:input.ownBench,
            enemyBench:input.enemyBench,
            schedule:dispatcher.schedule,
            maxBranches:remaining
        },dispatcher.resolve);

        if (result.status !== "evaluated") {
            return held(
                "residual_schedule_held",
                result
            );
        }

        if (!charge(result.generatedBranches)) {
            return held("branch_budget_exceeded");
        }

        const outcomes = [];

        for (const outcome of result.outcomes) {
            const classification = classify(
                outcome.state,input
            );

            if (
                classification === "unknown" ||
                classification !==
                    outcome.classification
            ) {
                return held(
                    "classification_conflict",
                    "residual"
                );
            }

            outcomes.push({
                state:outcome.state,
                probability:
                    branch.probability *
                    outcome.probability,
                classification,
                phases:[
                    ...branch.phases,
                    {
                        phase:"residual",
                        events:outcome.events
                    }
                ]
            });
        }

        return {
            status:"evaluated",
            outcomes
        };
    }

    for (const phase of [
        "before_residual",
        "residual",
        "after_residual"
    ]) {
        const nextBranches = [];

        for (const branch of branches) {
            if (
                branch.classification !== "ongoing"
            ) {
                nextBranches.push(branch);
                continue;
            }

            if (
                phase !== "before_residual" &&
                branch.state.own.currentHP > 0 &&
                branch.state.enemy.currentHP > 0 &&
                speedEvidenceChanged(
                    initial,
                    branch.state
                )
            ) {
                return held(
                    "effective_speed_reconfirmation_required",
                    phase
                );
            }

            const result = phase === "residual"
                ? runResidual(branch)
                : runUpdate(branch,phase);

            if (result.status !== "evaluated") {
                return result;
            }

            nextBranches.push(...result.outcomes);

            if (
                nextBranches.length >
                input.maxBranches
            ) {
                return held(
                    "branch_budget_exceeded"
                );
            }
        }

        branches = nextBranches;
    }

    const probabilitySum = branches.reduce(
        (sum,b) => sum+b.probability,
        0
    );

    if (
        !Number.isFinite(probabilitySum) ||
        Math.abs(probabilitySum-1) > 1e-9 ||
        branches.some(
            b => !Number.isFinite(b.probability) ||
                b.probability <= 0
        )
    ) {
        return held("probability_mass_invalid");
    }

    const outcomes = branches.map(branch => ({
        ...branch,
        replacementRequired:{
            own:
                branch.classification === "ongoing" &&
                branch.state.own.currentHP === 0 &&
                input.ownBench > 0,
            enemy:
                branch.classification === "ongoing" &&
                branch.state.enemy.currentHP === 0 &&
                input.enemyBench > 0
        }
    }));

    const chance = classification =>
        outcomes.filter(
            b => b.classification === classification
        ).reduce(
            (sum,b) => sum+b.probability,
            0
        );

    return {
        status:"evaluated",
        reason:"supported_integration_completed",
        outcomes,
        probabilitySum,
        generatedBranches,
        maxBranches:input.maxBranches,
        expectedOwnHP:outcomes.reduce(
            (sum,b) =>
                sum+b.state.own.currentHP*b.probability,
            0
        ),
        expectedEnemyHP:outcomes.reduce(
            (sum,b) =>
                sum+b.state.enemy.currentHP*b.probability,
            0
        ),
        winChance:chance("win"),
        lossChance:chance("loss"),
        drawChance:chance("draw"),
        ongoingChance:chance("ongoing"),
        integrationCalculated:true,
        mechanicsCoverage:
            "supported_seven_residual_modules",
        residualOrderSource:
            "caller_confirmed",
        updateBoundarySource:
            "caller_confirmed",
        ...FLAGS
    };
}

module.exports = {
    evaluateResidualUpdateIntegration
};
