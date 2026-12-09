"use strict";

const {
    createVolatileDamageResidualEvents,
    resolveVolatileDamageResidualEvent,
    reconcileNightmareAfterStatusChange
} = require("./gen4_residual_volatile_damage_event");

const {
    reconcileVolatileDamageAfterFaint
} = require("./gen4_volatile_damage_lifecycle");


const SIDES = Object.freeze(["own", "enemy"]);

const DAMAGE_EVENTS =
    createVolatileDamageResidualEvents();

const DAMAGE_BY_ID = new Map(
    DAMAGE_EVENTS.map(event => [event.id, event])
);

function isObject(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function exactKeys(value, keys) {
    return isObject(value) &&
        Object.keys(value).length === keys.length &&
        keys.every(key =>
            Object.prototype.hasOwnProperty.call(
                value,
                key
            )
        );
}

function held(reason, detail) {
    return {
        status: "held",
        reason,
        ...(detail === undefined ? {} : {detail}),
        diagnosticOnly: true,
        executionAuthorized: false,
        formalEvidenceAuthorized: false,
        productionSelectionAuthorized: false,
        turnOutcomeCalculated: false,
        battleResultCalculated: false
    };
}

function validMember(pokemon) {
    return isObject(pokemon) &&
        typeof pokemon.memberId === "string" &&
        pokemon.memberId.trim().length > 0 &&
        pokemon.memberId.length <= 256 &&
        Number.isSafeInteger(pokemon.currentHP) &&
        Number.isSafeInteger(pokemon.maxHP) &&
        pokemon.maxHP >= 1 &&
        pokemon.maxHP <= 714 &&
        pokemon.currentHP >= 0 &&
        pokemon.currentHP <= pokemon.maxHP &&
        typeof pokemon.active === "boolean" &&
        (
            pokemon.fainted === undefined ||
            pokemon.fainted ===
                (pokemon.currentHP === 0)
        ) &&
        (
            pokemon.config === undefined ||
            pokemon.config === null ||
            isObject(pokemon.config)
        ) &&
        (
            pokemon.config?.curHP === undefined ||
            pokemon.config.curHP === pokemon.currentHP
        );
}

function validState(state) {
    return exactKeys(state, [
        "own",
        "enemy",
        "field"
    ]) &&
        isObject(state.field) &&
        SIDES.every(side =>
            validMember(state[side])
        ) &&
        state.own.memberId !== state.enemy.memberId;
}

function readStatus(pokemon) {
    if (pokemon.statusKnown === false) {
        return null;
    }

    const direct = pokemon.status;
    const mirrored = pokemon.config?.status;

    if (
        direct !== undefined &&
        mirrored !== undefined &&
        direct !== mirrored
    ) {
        return null;
    }

    const status = direct ?? mirrored;

    return [
        "",
        "brn",
        "psn",
        "tox",
        "par",
        "slp",
        "frz",
        "fnt"
    ].includes(status)
        ? status
        : null;
}

function readFlag(value) {
    if (
        value === undefined ||
        value === null ||
        value === false
    ) {
        return false;
    }

    if (value === true) {
        return true;
    }

    if (
        !isObject(value) ||
        value.known === false ||
        value.status === "unknown" ||
        typeof value.active !== "boolean"
    ) {
        return null;
    }

    return value.active;
}

function readEffect(pokemon, effect) {
    if (pokemon.volatilesKnown === false) {
        return null;
    }

    const containers = [
        pokemon,
        pokemon.volatiles,
        pokemon.config,
        pokemon.config?.volatiles
    ].filter(isObject);

    const values = [];

    for (const container of containers) {
        if (
            Object.prototype.hasOwnProperty.call(
                container,
                effect
            )
        ) {
            values.push(
                readFlag(container[effect])
            );
        }
    }

    if (values.length === 0) {
        return false;
    }

    if (
        values.includes(null) ||
        new Set(values).size !== 1
    ) {
        return null;
    }

    return values[0];
}

function singleState(result) {
    if (
        result?.status !== "evaluated" ||
        !Array.isArray(result.outcomes) ||
        result.outcomes.length !== 1 ||
        result.outcomes[0].probability !== 1
    ) {
        return null;
    }

    return result.outcomes[0].state;
}

function reconcileResidualLifecycle(input) {
    if (
        !exactKeys(input, ["before", "after"]) ||
        !validState(input.before) ||
        !validState(input.after)
    ) {
        return held("invalid_lifecycle_state");
    }

    const before = input.before;
    let after = structuredClone(input.after);
    const transitions = [];

    for (const side of SIDES) {
        const prior = before[side];
        const current = after[side];

        if (
            prior.memberId !== current.memberId ||
            prior.species !== current.species ||
            prior.maxHP !== current.maxHP
        ) {
            return held("residual_identity_changed", side);
        }

        if (
            prior.currentHP === 0 &&
            current.currentHP > 0
        ) {
            return held("residual_revival", side);
        }

        for (const effect of ["nightmare", "curse"]) {
            if (
                readEffect(prior, effect) === null ||
                readEffect(current, effect) === null
            ) {
                return held("unknown_volatile_state", side);
            }
        }

        if (
            prior.currentHP > 0 &&
            current.currentHP === 0
        ) {
            current.fainted = true;

            const result =
                reconcileVolatileDamageAfterFaint({
                    before,
                    after,
                    side,
                    faintConfirmed: true
                });

            const reconciled = singleState(result);

            if (!reconciled) {
                return held(
                    "faint_reconciliation_held",
                    result?.reason
                );
            }

            after = reconciled;

            transitions.push({
                side,
                kind: "faint_cleanup"
            });

            continue;
        }

        if (current.currentHP === 0) {
            continue;
        }

        const priorStatus = readStatus(prior);
        const currentStatus = readStatus(current);

        if (
            priorStatus === null ||
            currentStatus === null ||
            priorStatus === "fnt" ||
            currentStatus === "fnt"
        ) {
            return held("unknown_status_transition", side);
        }

        if (
            priorStatus === "slp" &&
            currentStatus !== "slp"
        ) {
            const result =
                reconcileNightmareAfterStatusChange({
                    before,
                    after,
                    side,
                    transitionConfirmed: true
                });

            const reconciled = singleState(result);

            if (!reconciled) {
                return held(
                    "sleep_reconciliation_held",
                    result?.reason
                );
            }

            after = reconciled;

            transitions.push({
                side,
                kind: "sleep_cure"
            });
        }
    }

    return {
        status: "evaluated",
        state: after,
        transitions
    };
}

function wrapResidualResolver(resolveEvent) {
    if (typeof resolveEvent !== "function") {
        throw new TypeError("Resolver required");
    }

    return function wrappedResolver(input) {
        if (
            !exactKeys(input, ["event", "state"]) ||
            !isObject(input.event) ||
            !validState(input.state)
        ) {
            return held("invalid_residual_dispatch");
        }

        const before = structuredClone(input.state);

        let result;

        try {
            result = resolveEvent(
                structuredClone(input)
            );
        } catch (error) {
            return held(
                "residual_resolver_exception",
                error.message
            );
        }

        if (result?.status === "held") {
            return result;
        }

        if (
            !exactKeys(result, [
                "status",
                "outcomes"
            ]) ||
            result.status !== "evaluated" ||
            !Array.isArray(result.outcomes) ||
            result.outcomes.length === 0
        ) {
            return held("invalid_residual_result");
        }

        const outcomes = [];

        for (const outcome of result.outcomes) {
            if (
                !exactKeys(outcome, [
                    "state",
                    "probability",
                    "reason"
                ]) ||
                !Number.isFinite(outcome.probability) ||
                outcome.probability <= 0 ||
                outcome.probability > 1 ||
                typeof outcome.reason !== "string"
            ) {
                return held("invalid_residual_outcome");
            }

            const reconciliation =
                reconcileResidualLifecycle({
                    before,
                    after: outcome.state
                });

            if (
                reconciliation.status !== "evaluated"
            ) {
                return reconciliation;
            }

            outcomes.push({
                state: reconciliation.state,
                probability: outcome.probability,
                reason: outcome.reason
            });
        }

        const sum = outcomes.reduce(
            (total, outcome) =>
                total + outcome.probability,
            0
        );

        if (Math.abs(sum - 1) > 1e-9) {
            return held("invalid_residual_probability");
        }

        return {
            status: "evaluated",
            outcomes
        };
    };
}

function collectVolatileDamageEvents(state) {
    if (!validState(state)) {
        return held("invalid_collection_state");
    }

    const events = [];

    for (const event of DAMAGE_EVENTS) {
        const pokemon = state[event.side];

        if (pokemon.currentHP === 0) {
            continue;
        }

        if (pokemon.active !== true) {
            return held("inactive_living_member");
        }

        const effect = event.id.startsWith("nightmare")
            ? "nightmare"
            : "curse";

        const active = readEffect(pokemon, effect);

        if (active === null) {
            return held("unknown_volatile_state");
        }

        if (active) {
            events.push(structuredClone(event));
        }
    }

    return {
        status: "evaluated",
        events
    };
}

function evaluateVolatileDamageIntegration(
    input,
    resolveBaseEvent
) {
    if (!exactKeys(input, [
        "state",
        "ownBench",
        "enemyBench",
        "baseEvents",
        "abilityMetadata",
        "volatileMetadata",
        "speeds",
        "trickRoom",
        "speedEvidenceConfirmed",
        "handlerMetadataConfirmed",
        "coverageConfirmed",
        "maxBranches"
    ])) {
        return held("invalid_integration_input");
    }

    if (
        !validState(input.state) ||
        !Array.isArray(input.baseEvents) ||
        !isObject(input.volatileMetadata) ||
        typeof resolveBaseEvent !== "function" ||
        input.speedEvidenceConfirmed !== true ||
        input.handlerMetadataConfirmed !== true ||
        input.coverageConfirmed !== true
    ) {
        return held("integration_evidence_missing");
    }

    const collected =
        collectVolatileDamageEvents(input.state);

    if (collected.status !== "evaluated") {
        return collected;
    }

    const registered = new Set(
        collected.events.map(event => event.id)
    );

    const metadataKeys = Object.keys(
        input.volatileMetadata
    );

    if (
        metadataKeys.length !== registered.size ||
        metadataKeys.some(id => !registered.has(id))
    ) {
        return held("volatile_metadata_mismatch");
    }

    const baseEvents = structuredClone(input.baseEvents);

    for (const entry of baseEvents) {
        if (
            !isObject(entry?.event) ||
            DAMAGE_BY_ID.has(entry.event.id)
        ) {
            return held("reserved_volatile_event");
        }
    }

    for (const event of collected.events) {
        const metadata =
            input.volatileMetadata[event.id];

        if (!exactKeys(metadata, [
            "priority",
            "effectOrder"
        ])) {
            return held("invalid_volatile_metadata");
        }

        baseEvents.push({
            event,
            priority: metadata.priority,
            effectOrder: metadata.effectOrder
        });
    }

    /*
     * Ability schedule owns ability registration and
     * handler ordering. Its internal ability dispatch
     * cannot be intercepted by a base-event wrapper.
     *
     * Therefore ability outcomes must be reconciled
     * before the next handler executes, using the
     * public ordered scheduler directly.
     */

    const {
        collectAbilityResidualEvents
    } = require("./gen4_residual_ability_schedule");

    const {
        resolveAbilityResidualEvent,
        createAbilityResidualEvents
    } = require("./gen4_residual_ability_event");

    const {
        evaluateHandlerOrderedResidualSchedule
    } = require("./gen4_residual_scheduler");

    const abilities =
        collectAbilityResidualEvents(input.state);

    if (abilities.status !== "evaluated") {
        return held(
            "ability_collection_held",
            abilities.reason
        );
    }

    if (
        !Array.isArray(abilities.events) ||
        !isObject(input.abilityMetadata)
    ) {
        return held("invalid_ability_inventory");
    }

    const abilityIds = new Set(
        abilities.events.map(event => event.id)
    );

    const reservedAbilityIds = new Set(
        createAbilityResidualEvents().map(
            event => event.id
        )
    );

    if (
        Object.keys(input.abilityMetadata).length !==
            abilityIds.size ||
        Object.keys(input.abilityMetadata).some(
            id => !abilityIds.has(id)
        )
    ) {
        return held("ability_metadata_mismatch");
    }

    for (const entry of baseEvents) {
        if (reservedAbilityIds.has(entry.event.id)) {
            return held("reserved_ability_event");
        }
    }

    for (const event of abilities.events) {
        const metadata =
            input.abilityMetadata[event.id];

        if (!exactKeys(metadata, [
            "priority",
            "effectOrder"
        ])) {
            return held("invalid_ability_metadata");
        }

        baseEvents.push({
            event: structuredClone(event),
            priority: metadata.priority,
            effectOrder: metadata.effectOrder
        });
    }

    const ids = baseEvents.map(
        entry => entry.event.id
    );

    if (new Set(ids).size !== ids.length) {
        return held("duplicate_handler_id");
    }

    const dispatch = wrapResidualResolver(
        function resolve(input) {
            const id = input.event.id;

            if (registered.has(id)) {
                return resolveVolatileDamageResidualEvent(
                    input
                );
            }

            if (abilityIds.has(id)) {
                return resolveAbilityResidualEvent(
                    input
                );
            }

            return resolveBaseEvent(input);
        }
    );

    let result;

    try {
        result = evaluateHandlerOrderedResidualSchedule({
            own: structuredClone(input.state.own),
            enemy: structuredClone(input.state.enemy),
            field: structuredClone(input.state.field),
            ownBench: input.ownBench,
            enemyBench: input.enemyBench,
            orderEvidence: {
                events: baseEvents,
                speeds: structuredClone(input.speeds),
                trickRoom: input.trickRoom,
                speedEvidenceConfirmed: true,
                handlerMetadataConfirmed: true
            },
            maxBranches: input.maxBranches
        }, dispatch);
    } catch (error) {
        return held(
            "ordered_scheduler_rejected",
            error.message
        );
    }

    if (result.status !== "evaluated") {
        return held(
            "ordered_schedule_held",
            result.reason
        );
    }

    return {
        ...result,
        volatileDamageIntegrationCalculated: true,
        registeredVolatileEvents: [...registered],
        registeredAbilityEvents: [...abilityIds],
        lifecycleReconciliationApplied: true,
        diagnosticOnly: true,
        executionAuthorized: false,
        formalEvidenceAuthorized: false,
        productionSelectionAuthorized: false,
        turnOutcomeCalculated: false,
        battleResultCalculated: false
    };
}

module.exports = Object.freeze({
    reconcileResidualLifecycle,
    wrapResidualResolver,
    collectVolatileDamageEvents,
    evaluateVolatileDamageIntegration
});
