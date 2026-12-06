"use strict";

const SIDES = Object.freeze(["own","enemy"]);

const INITIAL_DURATION = 5;

function isRecord(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function held(reason) {
    return {
        status: "held",
        reason,
        outcomes: []
    };
}

function resolved(state, reason) {
    return {
        status: "evaluated",
        outcomes: [{
            state,
            probability: 1,
            reason
        }]
    };
}

function createEmbargoResidualEvents(order) {
    if (
        !Array.isArray(order) ||
        order.length !== 2 ||
        new Set(order).size !== 2 ||
        !SIDES.every(side => order.includes(side))
    ) {
        throw new Error("Invalid embargo event order");
    }

    return order.map(side => ({
        id: "embargo_residual_" + side,
        order: 10,
        subOrder: 18,
        mode: "individual",
        side
    }));
}

function readEmbargo(pokemon) {
    const direct = pokemon.embargo;
    const volatiles = pokemon.volatiles;

    if (
        volatiles !== undefined &&
        !isRecord(volatiles)
    ) {
        return {
            status: "held",
            reason: "invalid_volatile_state"
        };
    }

    const value = volatiles?.embargo;

    if (
        direct !== undefined &&
        typeof direct !== "boolean"
    ) {
        return {
            status: "held",
            reason: "embargo_activity_unknown"
        };
    }

    if (
        value === undefined ||
        value === null ||
        value === false
    ) {
        if (direct === true) {
            return {
                status: "held",
                reason: "embargo_duration_unknown"
            };
        }

        if (
            direct === undefined &&
            volatiles === undefined
        ) {
            return {
                status: "held",
                reason: "embargo_activity_unknown"
            };
        }

        return {
            status: "inactive"
        };
    }

    if (value === true) {
        return {
            status: "held",
            reason: direct === false
                ? "embargo_state_conflict"
                : "embargo_duration_unknown"
        };
    }

    if (!isRecord(value)) {
        return {
            status: "held",
            reason: "invalid_embargo_state"
        };
    }

    if (value.active === false) {
        if (direct === true) {
            return {
                status: "held",
                reason: "embargo_state_conflict"
            };
        }

        return {
            status: "inactive"
        };
    }

    if (value.active !== true) {
        return {
            status: "held",
            reason: "embargo_activity_unknown"
        };
    }

    if (direct === false) {
        return {
            status: "held",
            reason: "embargo_state_conflict"
        };
    }

    if (
        !Number.isSafeInteger(value.duration) ||
        value.duration < 1 ||
        value.duration > INITIAL_DURATION
    ) {
        return {
            status: "held",
            reason: "embargo_duration_unknown"
        };
    }

    return {
        status: "active",
        duration: value.duration
    };
}

function resolveEmbargoResidualEvent(input) {
    if (
        !isRecord(input) ||
        !isRecord(input.event) ||
        !isRecord(input.state)
    ) {
        return held("invalid_embargo_input");
    }

    const {event} = input;

    if (
        !SIDES.includes(event.side) ||
        event.id !== "embargo_residual_" + event.side ||
        event.order !== 10 ||
        event.subOrder !== 18 ||
        event.mode !== "individual"
    ) {
        return held("invalid_embargo_event");
    }

    for (const side of SIDES) {
        const pokemon = input.state[side];

        if (
            !isRecord(pokemon) ||
            !Number.isSafeInteger(pokemon.currentHP) ||
            !Number.isSafeInteger(pokemon.maxHP) ||
            pokemon.maxHP < 1 ||
            pokemon.maxHP > 714 ||
            pokemon.currentHP < 0 ||
            pokemon.currentHP > pokemon.maxHP
        ) {
            return held("invalid_pokemon_state:" + side);
        }
    }

    let state;

    try {
        state = structuredClone(input.state);
    } catch {
        return held("uncloneable_embargo_state");
    }

    const pokemon = state[event.side];

    if (pokemon.currentHP === 0) {
        return resolved(
            state,
            "embargo_skipped_fainted"
        );
    }

    const current = readEmbargo(pokemon);

    if (current.status === "held") {
        return held(current.reason);
    }

    if (current.status === "inactive") {
        return resolved(
            state,
            "embargo_inactive"
        );
    }

    if (current.duration > 1) {
        pokemon.volatiles.embargo.duration--;

        pokemon.embargo = true;

        return resolved(
            state,
            "embargo_duration_decremented"
        );
    }

    delete pokemon.volatiles.embargo;

    pokemon.embargo = false;

    // Independent item suppression is deliberately
    // preserved. Berry consumption belongs to Update.

    return resolved(
        state,
        "embargo_expired"
    );
}

module.exports = {
    INITIAL_DURATION,
    createEmbargoResidualEvents,
    resolveEmbargoResidualEvent
};
