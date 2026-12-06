"use strict";

const {
    resolveResidualEffectiveAbility
} = require("./gen4_residual_effective_ability");

const {
    createAbilityResidualEvents,
    resolveAbilityResidualEvent
} = require("./gen4_residual_ability_event");

const {
    evaluateHandlerOrderedResidualSchedule
} = require("./gen4_residual_scheduler");

const SIDES = ["own","enemy"];

const PREFIX = Object.freeze({
    shedskin:"shed_skin",
    speedboost:"speed_boost",
    baddreams:"bad_dreams"
});

const FLAGS = Object.freeze({
    diagnosticOnly:true,
    executionAuthorized:false,
    formalEvidenceAuthorized:false,
    productionSelectionAuthorized:false,
    naturalTriggerTimingCalculated:false,
    effectiveSpeedCalculated:false,
    residualCalculated:false,
    turnOutcomeCalculated:false,
    battleResultCalculated:false
});

function record(v) {
    return v !== null &&
        typeof v === "object" &&
        !Array.isArray(v);
}

function exactKeys(v,keys) {
    return record(v) &&
        Object.keys(v).length === keys.length &&
        keys.every(k => Object.hasOwn(v,k));
}

function held(reason,detail = null) {
    return {
        status:"held",
        reason,
        detail,
        outcomes:[],
        abilityScheduleCalculated:false,
        ...FLAGS
    };
}

function validHP(p) {
    return record(p) &&
        Number.isSafeInteger(p.currentHP) &&
        Number.isSafeInteger(p.maxHP) &&
        p.maxHP >= 1 &&
        p.maxHP <= 714 &&
        p.currentHP >= 0 &&
        p.currentHP <= p.maxHP;
}

function collectAbilityResidualEvents(state) {
    if (
        !exactKeys(state,["own","enemy","field"]) ||
        !record(state.field)
    ) {
        return held("invalid_state");
    }

    const definitions = createAbilityResidualEvents();
    const events = [];
    const evidence = {};

    for (const side of SIDES) {
        const p = state[side];

        if (!validHP(p)) {
            return held("invalid_hp",side);
        }

        if (
            p.fainted !== undefined &&
            p.fainted !== (p.currentHP === 0)
        ) {
            return held("fainted_state_conflict",side);
        }

        if (p.currentHP === 0) {
            evidence[side] = {
                effectiveAbility:null,
                reason:"source_fainted"
            };
            continue;
        }

        if (p.active !== true) {
            return held("active_source_unconfirmed",side);
        }

        const ability = resolveResidualEffectiveAbility(p);

        if (ability === null) {
            return held("effective_ability_unresolved",side);
        }

        evidence[side] = {
            effectiveAbility:ability,
            reason:ability === ""
                ? "ability_suppressed"
                : "ability_confirmed"
        };

        if (!Object.hasOwn(PREFIX,ability)) continue;

        const event = definitions.find(
            e => e.id === PREFIX[ability] + "_residual_" + side
        );

        if (!event) {
            return held("ability_definition_missing",side);
        }

        events.push(structuredClone(event));
    }

    return {
        status:"evaluated",
        events,
        evidence,
        abilityScheduleCalculated:true,
        ...FLAGS
    };
}

function evaluateAbilityResidualSchedule(input,resolveBaseEvent) {
    if (!exactKeys(input,[
        "state","ownBench","enemyBench",
        "baseEvents","abilityMetadata",
        "speeds","trickRoom",
        "speedEvidenceConfirmed",
        "handlerMetadataConfirmed",
        "coverageConfirmed","maxBranches"
    ])) {
        return held("invalid_input");
    }

    if (
        input.coverageConfirmed !== true ||
        input.speedEvidenceConfirmed !== true ||
        input.handlerMetadataConfirmed !== true
    ) {
        return held("schedule_evidence_unconfirmed");
    }

    if (
        !Array.isArray(input.baseEvents) ||
        !record(input.abilityMetadata) ||
        typeof resolveBaseEvent !== "function"
    ) {
        return held("invalid_dispatch_configuration");
    }

    const collected = collectAbilityResidualEvents(input.state);

    if (collected.status !== "evaluated") {
        return collected;
    }

    const reserved = new Set(
        createAbilityResidualEvents().map(e => e.id)
    );

    const registered = new Set();
    const events = [];

    for (const entry of input.baseEvents) {
        if (
            !exactKeys(entry,["event","priority","effectOrder"]) ||
            !record(entry.event) ||
            typeof entry.event.id !== "string" ||
            reserved.has(entry.event.id) ||
            registered.has(entry.event.id)
        ) {
            return held("invalid_base_event");
        }

        registered.add(entry.event.id);
        events.push(structuredClone(entry));
    }

    const selected = new Set(
        collected.events.map(e => e.id)
    );

    if (
        Object.keys(input.abilityMetadata).some(
            id => !selected.has(id)
        )
    ) {
        return held("unexpected_ability_metadata");
    }

    for (const event of collected.events) {
        const metadata = input.abilityMetadata[event.id];

        if (!exactKeys(metadata,["priority","effectOrder"])) {
            return held("ability_metadata_unresolved",event.id);
        }

        events.push({
            event:structuredClone(event),
            priority:metadata.priority,
            effectOrder:metadata.effectOrder
        });
    }

    let result;

    try {
        result = evaluateHandlerOrderedResidualSchedule({
            own:input.state.own,
            enemy:input.state.enemy,
            field:input.state.field,
            ownBench:input.ownBench,
            enemyBench:input.enemyBench,
            orderEvidence:{
                events,
                speeds:input.speeds,
                trickRoom:input.trickRoom,
                speedEvidenceConfirmed:true,
                handlerMetadataConfirmed:true
            },
            maxBranches:input.maxBranches
        },args => {
            if (selected.has(args.event.id)) {
                return resolveAbilityResidualEvent(args);
            }

            if (!registered.has(args.event.id)) {
                return {
                    status:"held",
                    reason:"unregistered_event"
                };
            }

            return resolveBaseEvent(args);
        });
    }
    catch (error) {
        return held("scheduler_rejected_input",error.message);
    }

    if (result.status !== "evaluated") {
        return held("ordered_schedule_held",result);
    }

    return {
        ...result,
        abilityScheduleCalculated:true,
        registeredAbilityEvents:
            collected.events.map(e => e.id),
        abilityEvidence:collected.evidence,
        ...FLAGS
    };
}

module.exports = Object.freeze({
    collectAbilityResidualEvents,
    evaluateAbilityResidualSchedule
});
