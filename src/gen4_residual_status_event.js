"use strict";

const {
    predictStatusResidual
} = require("./status_residual");

const SIDES = Object.freeze(["own","enemy"]);

const SUPPORTED_STATUS = Object.freeze([
    "",
    "brn",
    "psn",
    "tox",
    "par",
    "slp",
    "frz"
]);

function id(value) {
    return String(value ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g,"");
}

function held(reason) {
    return {
        status:"held",
        reason
    };
}

function resolved(state,reason) {
    return {
        status:"evaluated",
        outcomes:[{
            state,
            probability:1,
            reason
        }]
    };
}

function createStatusResidualEvents(order) {
    if (
        !Array.isArray(order) ||
        order.length !== 2 ||
        new Set(order).size !== 2 ||
        !SIDES.every(side => order.includes(side))
    ) {
        throw new Error("Invalid status residual order");
    }

    return order.map(side => ({
        id:"status_residual_" + side,
        order:10,
        subOrder:6,
        mode:"individual",
        side
    }));
}

function resolveStatusResidualEvent(input) {
    if (
        !input ||
        typeof input !== "object" ||
        !input.event ||
        !input.state
    ) {
        throw new Error("Invalid status event input");
    }

    const event = input.event;

    if (
        event.mode !== "individual" ||
        !SIDES.includes(event.side) ||
        event.id !== "status_residual_" + event.side ||
        event.order !== 10 ||
        event.subOrder !== 6
    ) {
        return held("unsupported_status_event");
    }

    const state = structuredClone(input.state);
    const pokemon = state[event.side];

    if (
        !pokemon ||
        !Number.isSafeInteger(pokemon.currentHP) ||
        !Number.isSafeInteger(pokemon.maxHP) ||
        pokemon.maxHP < 1 ||
        pokemon.maxHP > 714 ||
        pokemon.currentHP < 0 ||
        pokemon.currentHP > pokemon.maxHP
    ) {
        throw new Error("Invalid status event HP");
    }

    if (pokemon.currentHP === 0) {
        return resolved(
            state,"target_already_fainted"
        );
    }

    if (
        pokemon.status !== undefined &&
        pokemon.status !== null &&
        typeof pokemon.status !== "string"
    ) {
        throw new Error("Invalid status value");
    }

    const status = pokemon.status ?? "";

    if (!SUPPORTED_STATUS.includes(status)) {
        return held("unsupported_status:" + status);
    }

    if (!["brn","psn","tox"].includes(status)) {
        return resolved(
            state,"no_status_residual"
        );
    }

    const abilityValue =
        pokemon.ability ??
        pokemon.config?.ability;

    if (
        typeof abilityValue !== "string" ||
        !id(abilityValue)
    ) {
        return held("effective_ability_unknown");
    }

    const ability = id(abilityValue);

    if (
        pokemon.ability !== undefined &&
        pokemon.config?.ability !== undefined &&
        id(pokemon.ability) !==
            id(pokemon.config.ability)
    ) {
        return held("ability_state_conflict");
    }

    if (
        pokemon.abilitySuppressed === true ||
        pokemon.abilitySuppressed === "unknown" ||
        pokemon.gastroacid === true
    ) {
        return held("ability_suppression_unresolved");
    }

    if (
        status === "tox" &&
        !Number.isInteger(pokemon.toxicCounter)
    ) {
        return held("toxic_counter_unknown");
    }

    const counter = pokemon.toxicCounter ?? 0;

    if (
        !Number.isInteger(counter) ||
        counter < 0 ||
        counter > 15
    ) {
        throw new Error("Invalid toxic counter");
    }

    const result = predictStatusResidual({
        currentHP:pokemon.currentHP,
        maxHP:pokemon.maxHP,
        status,
        ability,
        toxicCounter:counter
    });

    let afterHP = result.afterHP;
    let reason = "existing_status_residual";

    // Gen 4 toxic damage rounds the base first.
    // Preserve the existing helper's counter handling.
    if (
        status === "tox" &&
        ability !== "magicguard" &&
        ability !== "poisonheal"
    ) {
        const base = Math.max(
            1,Math.floor(pokemon.maxHP/16)
        );

        afterHP = Math.max(
            0,
            pokemon.currentHP -
            base*result.toxicCounter
        );

        reason = "gen4_toxic_rounding";
    }

    if (ability === "magicguard") {
        reason = "magic_guard_status_damage_blocked";
    }

    if (
        ability === "poisonheal" &&
        ["psn","tox"].includes(status)
    ) {
        reason = "poison_heal";
    }

    pokemon.currentHP = afterHP;
    pokemon.toxicCounter = result.toxicCounter;
    pokemon.fainted = afterHP === 0;

    if (pokemon.config) {
        pokemon.config = {
            ...pokemon.config,
            curHP:afterHP,
            toxicCounter:result.toxicCounter
        };
    }

    return resolved(state,reason);
}

module.exports = Object.freeze({
    createStatusResidualEvents,
    resolveStatusResidualEvent
});
