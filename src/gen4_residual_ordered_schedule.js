"use strict";

const {
    evaluateResidualHandlerOrder
} = require("./gen4_residual_handler_order");

const FLAGS = Object.freeze({
    diagnosticOnly:true,
    executionAuthorized:false,
    formalEvidenceAuthorized:false,
    productionSelectionAuthorized:false,
    residualCalculated:false,
    turnOutcomeCalculated:false,
    battleResultCalculated:false
});

function held(reason,detail=null) {
    return {
        status:"held",
        reason,
        detail,
        outcomes:[],
        probabilitySum:null,
        residualScheduleCalculated:false,
        handlerOrderCalculated:false,
        ...FLAGS
    };
}

function exactKeys(value,keys) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        Object.keys(value).length === keys.length &&
        keys.every(key=>Object.hasOwn(value,key));
}

function evaluateOrderedResidualSchedule(
    input,resolveEvent,runSchedule
) {
    if (!exactKeys(input,[
        "own","enemy","field",
        "ownBench","enemyBench",
        "orderEvidence","maxBranches"
    ])) {
        return held("invalid_input");
    }

    if (
        typeof resolveEvent !== "function" ||
        typeof runSchedule !== "function"
    ) {
        return held("resolver_unavailable");
    }

    if (!exactKeys(input.orderEvidence,[
        "events","speeds","trickRoom",
        "speedEvidenceConfirmed",
        "handlerMetadataConfirmed"
    ])) {
        return held("invalid_order_evidence");
    }

    const budget=input.maxBranches;

    if (
        !Number.isSafeInteger(budget) ||
        budget < 1 ||
        budget > 100000
    ) {
        return held("invalid_branch_budget");
    }

    const snapshot=structuredClone(input);

    const orderResult=evaluateResidualHandlerOrder({
        ...snapshot.orderEvidence,
        maxBranches:budget
    });

    if (orderResult.status !== "evaluated") {
        return held(
            "handler_order_held",
            orderResult.reason
        );
    }

    if (
        !Array.isArray(orderResult.outcomes) ||
        orderResult.outcomes.length === 0 ||
        !Number.isFinite(orderResult.probabilitySum) ||
        Math.abs(orderResult.probabilitySum-1)>1e-9
    ) {
        return held("invalid_order_probability");
    }

    // Charge the ordering work as well as scheduler work.
    // Require an explicit counter when supplied by the
    // order module, and never charge fewer than its
    // materialized order branches.
    let generatedBranches=orderResult.outcomes.length;

    if (orderResult.generatedBranches !== undefined) {
        if (
            !Number.isSafeInteger(
                orderResult.generatedBranches
            ) ||
            orderResult.generatedBranches < 0
        ) {
            return held("invalid_order_branch_count");
        }

        generatedBranches=Math.max(
            generatedBranches,
            orderResult.generatedBranches
        );
    }

    if (generatedBranches>budget) {
        return held("branch_budget_exceeded");
    }

    const originals=new Map(
        snapshot.orderEvidence.events.map(
            entry=>[entry.event.id,entry.event]
        )
    );

    const outcomes=[];

    for (const order of orderResult.outcomes) {
        if (
            !Array.isArray(order.schedule) ||
            !Array.isArray(order.order) ||
            order.schedule.length !== originals.size ||
            order.order.length !== originals.size ||
            !Number.isFinite(order.probability) ||
            order.probability<=0 ||
            order.probability>1
        ) {
            return held("invalid_order_branch");
        }

        const ids=new Set();

        for (let i=0;i<order.schedule.length;i++) {
            const event=order.schedule[i];
            const original=originals.get(event.id);

            if (
                !original ||
                ids.has(event.id) ||
                order.order[i] !== event.id ||
                !exactKeys(event,[
                    "id","order","subOrder","mode","side"
                ]) ||
                Object.keys(original).some(
                    key=>original[key]!==event[key]
                )
            ) {
                return held("event_identity_conflict");
            }

            ids.add(event.id);
        }

        const remaining=budget-generatedBranches;

        if (remaining<1) {
            return held("branch_budget_exceeded");
        }

        const result=runSchedule({
            own:snapshot.own,
            enemy:snapshot.enemy,
            field:snapshot.field,
            ownBench:snapshot.ownBench,
            enemyBench:snapshot.enemyBench,
            schedule:order.schedule,
            maxBranches:remaining
        },resolveEvent);

        if (result.status !== "evaluated") {
            return held(
                "ordered_schedule_held",
                result.reason
            );
        }

        if (
            !Number.isSafeInteger(
                result.generatedBranches
            ) ||
            result.generatedBranches<0
        ) {
            return held("invalid_schedule_branch_count");
        }

        generatedBranches+=result.generatedBranches;

        if (generatedBranches>budget) {
            return held("branch_budget_exceeded");
        }

        for (const branch of result.outcomes) {
            const probability=
                order.probability*branch.probability;

            if (
                !Number.isFinite(probability) ||
                probability<=0
            ) {
                return held("branch_probability_invalid");
            }

            outcomes.push({
                ...branch,
                probability,
                handlerOrder:[...order.order],
                handlerOrderProbability:order.probability
            });

            if (outcomes.length>budget) {
                return held("branch_budget_exceeded");
            }
        }
    }

    const probabilitySum=outcomes.reduce(
        (sum,b)=>sum+b.probability,0
    );

    if (
        !Number.isFinite(probabilitySum) ||
        Math.abs(probabilitySum-1)>1e-9
    ) {
        return held("probability_mass_invalid");
    }

    const chance=classification=>outcomes.reduce(
        (sum,b)=>sum+(
            b.classification===classification
                ? b.probability:0
        ),0
    );

    const expectedHP=side=>outcomes.reduce(
        (sum,b)=>sum+
            b.state[side].currentHP*b.probability,
        0
    );

    return {
        status:"evaluated",
        reason:"handler_order_schedule_completed",
        outcomes,
        probabilitySum,
        generatedBranches,
        maxBranches:budget,
        expectedOwnHP:expectedHP("own"),
        expectedEnemyHP:expectedHP("enemy"),
        winChance:chance("win"),
        lossChance:chance("loss"),
        drawChance:chance("draw"),
        ongoingChance:chance("ongoing"),
        orderSource:"verified_handler_order",
        eventSource:"caller_supplied_resolver",
        handlerOrderCalculated:true,
        residualScheduleCalculated:true,
        ...FLAGS
    };
}

module.exports=Object.freeze({
    evaluateOrderedResidualSchedule
});
