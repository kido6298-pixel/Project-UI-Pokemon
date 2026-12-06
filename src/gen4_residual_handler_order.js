"use strict";

const SIDES = Object.freeze(["own","enemy"]);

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

function flags(calculated) {
    return {
        diagnosticOnly:true,
        handlerOrderCalculated:calculated,
        naturalTriggerTimingCalculated:false,
        effectiveSpeedCalculated:false,
        residualCalculated:false,
        exactRngCalculated:false,
        liveStateMutationApplied:false,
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
        probabilitySum:0,
        ...flags(false)
    };
}

function validInteger(value,min,max) {
    return Number.isSafeInteger(value) &&
        value >= min &&
        value <= max;
}

function compareResidualHandlers(a,b) {
    return a.order-b.order ||
        b.priority-a.priority ||
        b.speed-a.speed ||
        a.subOrder-b.subOrder ||
        a.effectOrder-b.effectOrder;
}

function factorialWithinLimit(n,limit) {
    let result = 1;

    for(let i=2;i<=n;i++) {
        if(result > limit/i) return null;
        result *= i;
    }

    return result;
}

function permutations(values) {
    if(values.length <= 1) {
        return [values.slice()];
    }

    const result = [];

    for(let i=0;i<values.length;i++) {
        const remaining = values.filter(
            (_,index)=>index!==i
        );

        for(const tail of permutations(remaining)) {
            result.push([values[i],...tail]);
        }
    }

    return result;
}

function evaluateResidualHandlerOrder(input) {
    if(!exactKeys(input,[
        "events",
        "speeds",
        "trickRoom",
        "speedEvidenceConfirmed",
        "handlerMetadataConfirmed",
        "maxBranches"
    ])) {
        return held("invalid_input");
    }

    if(
        input.speedEvidenceConfirmed !== true ||
        input.handlerMetadataConfirmed !== true
    ) {
        return held("order_evidence_unconfirmed");
    }

    if(
        typeof input.trickRoom !== "boolean" ||
        !exactKeys(input.speeds,SIDES) ||
        !SIDES.every(side =>
            validInteger(input.speeds[side],1,1000000)
        )
    ) {
        return held("invalid_speed_evidence");
    }

    if(!validInteger(input.maxBranches,1,100000)) {
        return held("invalid_branch_budget");
    }

    if(
        !Array.isArray(input.events) ||
        input.events.length > 256
    ) {
        return held("invalid_events");
    }

    const ids = new Set();
    const handlers = [];

    for(const entry of input.events) {
        if(!exactKeys(entry,[
            "event","priority","effectOrder"
        ])) {
            return held("invalid_handler_metadata");
        }

        const event = entry.event;

        if(!exactKeys(event,[
            "id","order","subOrder","mode","side"
        ])) {
            return held("invalid_event");
        }

        if(
            typeof event.id !== "string" ||
            !event.id ||
            ids.has(event.id)
        ) {
            return held("invalid_event_id");
        }

        ids.add(event.id);

        if(
            !validInteger(event.order,1,1000000) ||
            !validInteger(event.subOrder,0,1000000) ||
            !validInteger(entry.priority,-1000000,1000000) ||
            !validInteger(entry.effectOrder,0,1000000)
        ) {
            return held("invalid_handler_priority");
        }

        if(
            event.mode !== "individual" &&
            event.mode !== "atomic"
        ) {
            return held("invalid_event_mode");
        }

        if(
            event.mode === "individual" &&
            !SIDES.includes(event.side)
        ) {
            return held("invalid_event_side");
        }

        if(
            event.mode === "atomic" &&
            event.side !== null
        ) {
            return held("invalid_atomic_side");
        }

        const speed = event.mode === "atomic"
            ? 0
            : input.speeds[event.side] *
                (input.trickRoom ? -1 : 1);

        handlers.push({
            event:structuredClone(event),
            order:event.order,
            priority:entry.priority,
            speed,
            subOrder:event.subOrder,
            effectOrder:entry.effectOrder
        });
    }

    handlers.sort(compareResidualHandlers);

    const groups = [];

    for(const handler of handlers) {
        const last = groups[groups.length-1];

        if(
            last &&
            compareResidualHandlers(last[0],handler)===0
        ) {
            last.push(handler);
        } else {
            groups.push([handler]);
        }
    }

    let branchCount = 1;
    const tieGroups = [];

    for(const group of groups) {
        const count = factorialWithinLimit(
            group.length,
            Math.floor(input.maxBranches/branchCount)
        );

        if(count === null) {
            return held("branch_budget_exceeded");
        }

        branchCount *= count;

        if(group.length>1) {
            tieGroups.push({
                eventIds:group.map(h=>h.event.id),
                permutations:count
            });
        }
    }

    let branches = [[]];

    for(const group of groups) {
        const orders = permutations(group);
        const next = [];

        for(const branch of branches) {
            for(const order of orders) {
                next.push([...branch,...order]);
            }
        }

        branches = next;
    }

    const outcomes = branches.map(branch=>({
        schedule:branch.map(
            handler=>structuredClone(handler.event)
        ),
        order:branch.map(handler=>handler.event.id),
        probability:1/branchCount
    }));

    return {
        status:"evaluated",
        reason:"handler_order_resolved",
        orderModel:"showdown_gen4_handler_snapshot",
        speedSource:"caller_confirmed_effective_speed",
        handlerMetadataSource:"caller_confirmed",
        tieModel:"uniform_permutation_per_equal_group",
        signedSpeeds:{
            own:input.speeds.own *
                (input.trickRoom ? -1 : 1),
            enemy:input.speeds.enemy *
                (input.trickRoom ? -1 : 1)
        },
        tieGroups,
        outcomes,
        probabilitySum:outcomes.reduce(
            (sum,outcome)=>sum+outcome.probability,0
        ),
        generatedBranches:branchCount,
        maxBranches:input.maxBranches,
        ...flags(true)
    };
}

module.exports = Object.freeze({
    compareResidualHandlers,
    evaluateResidualHandlerOrder
});
