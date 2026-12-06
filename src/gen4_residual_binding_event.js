"use strict";

const { Dex } = require("pokemon-showdown");

const dex = Dex.mod("gen4");

const SIDES = ["own", "enemy"];

const BINDING_MOVES = Object.freeze([
    "bind",
    "wrap",
    "firespin",
    "whirlpool",
    "sandtomb",
    "magmastorm"
]);

function clone(value) {
    return structuredClone(value);
}

function id(value) {
    return typeof value === "string"
        ? value.toLowerCase().replace(/[^a-z0-9]/g, "")
        : null;
}

function object(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function validHP(pokemon) {
    return object(pokemon) &&
        Number.isInteger(pokemon.currentHP) &&
        Number.isInteger(pokemon.maxHP) &&
        pokemon.maxHP >= 1 &&
        pokemon.maxHP <= 714 &&
        pokemon.currentHP >= 0 &&
        pokemon.currentHP <= pokemon.maxHP;
}

function held(reason) {
    return {
        status: "held",
        reason,
        outcomes: []
    };
}

function evaluated(state, reason) {
    return {
        status: "evaluated",
        outcomes: [{
            state,
            probability: 1,
            reason
        }]
    };
}

function opposite(side) {
    return side === "own" ? "enemy" : "own";
}

function createBindingResidualEvents(order) {
    if (
        !Array.isArray(order) ||
        order.length !== 2 ||
        new Set(order).size !== 2 ||
        !order.every(side => SIDES.includes(side))
    ) {
        throw new TypeError("Invalid binding residual order");
    }

    return order.map(side => ({
        id: "binding_residual_" + side,
        order: 10,
        subOrder: 9,
        mode: "individual",
        side
    }));
}

function validEvent(event) {
    return object(event) &&
        SIDES.includes(event.side) &&
        event.id === "binding_residual_" + event.side &&
        event.order === 10 &&
        event.subOrder === 9 &&
        event.mode === "individual";
}

function readBinding(pokemon) {
    const volatiles = pokemon.volatiles;

    if (
        volatiles !== undefined &&
        !object(volatiles)
    ) {
        return { unknown: true };
    }

    if (pokemon.bindingKnown === false) {
        return { unknown: true };
    }

    // Canonical diagnostic representation only.
    // Other representations require an explicit adapter.
    if (
        pokemon.binding !== undefined ||
        pokemon.partiallytrapped !== undefined ||
        pokemon.partiallyTrapped !== undefined
    ) {
        return { unknown: true };
    }

    const value = volatiles?.partiallytrapped;

    if (value === undefined || value === null || value === false) {
        return { active: false };
    }

    if (!object(value)) {
        return { unknown: true };
    }

    if (value.active === false) {
        return { active: false };
    }

    if (
        value.active !== true ||
        value.known === false
    ) {
        return { unknown: true };
    }

    return {
        active: true,
        value
    };
}

function validIdentity(value) {
    return typeof value === "string" &&
        value.trim().length > 0 &&
        value.length <= 256;
}

function effectiveAbility(pokemon) {
    if (
        pokemon.abilityKnown === false ||
        pokemon.abilitySuppressed === true ||
        pokemon.abilitySuppressed === "unknown" ||
        pokemon.volatiles?.gastroacid
    ) {
        return null;
    }

    const direct = pokemon.ability;
    const configured = pokemon.config?.ability;

    if (
        direct !== undefined &&
        configured !== undefined &&
        id(direct) !== id(configured)
    ) {
        return null;
    }

    const ability = id(direct ?? configured);

    if (!ability) {
        return null;
    }

    const entry = dex.abilities.get(ability);

    if (!entry.exists || entry.gen > 4) {
        return null;
    }

    return ability;
}

function clearBinding(pokemon) {
    delete pokemon.volatiles.partiallytrapped;
}

function setHP(pokemon, hp) {
    pokemon.currentHP = Math.max(
        0,
        Math.min(pokemon.maxHP, hp)
    );

    pokemon.fainted = pokemon.currentHP === 0;

    if (object(pokemon.config)) {
        pokemon.config.curHP = pokemon.currentHP;
    }
}

function resolveBindingResidualEvent(input) {
    if (
        !object(input) ||
        !validEvent(input.event) ||
        !object(input.state) ||
        !validHP(input.state.own) ||
        !validHP(input.state.enemy) ||
        !object(input.state.field)
    ) {
        return held("invalid_binding_event_input");
    }

    const state = clone(input.state);
    const side = input.event.side;

    const target = state[side];
    const source = state[opposite(side)];

    if (target.currentHP === 0) {
        return evaluated(
            state,
            "binding_target_already_fainted"
        );
    }

    const binding = readBinding(target);

    if (binding.unknown) {
        return held("binding_state_unknown");
    }

    if (!binding.active) {
        return evaluated(
            state,
            "binding_not_active"
        );
    }

    const effect = binding.value;

    if (
        !Number.isInteger(effect.duration) ||
        effect.duration < 1 ||
        effect.duration > 6
    ) {
        return held("binding_duration_unknown");
    }

    if (
        !BINDING_MOVES.includes(id(effect.move)) ||
        effect.boundDivisor !== 16 ||
        effect.sourceSide !== opposite(side)
    ) {
        return held("binding_context_unsupported");
    }

    // Expiration precedes the residual callback.
    if (effect.duration === 1) {
        clearBinding(target);

        return evaluated(
            state,
            "binding_duration_expired"
        );
    }

    if (
        !validIdentity(effect.sourceMemberId) ||
        !validIdentity(source.memberId)
    ) {
        return held("binding_source_identity_unknown");
    }

    if (effect.sourceMemberId !== source.memberId) {
        clearBinding(target);

        return evaluated(
            state,
            "binding_source_replaced"
        );
    }

    if (source.currentHP === 0 || source.fainted === true) {
        clearBinding(target);

        return evaluated(
            state,
            "binding_source_fainted"
        );
    }

    if (
        typeof source.active !== "boolean" ||
        !Number.isInteger(source.activeTurns) ||
        source.activeTurns < 0
    ) {
        return held("binding_source_activity_unknown");
    }

    if (!source.active || source.activeTurns === 0) {
        clearBinding(target);

        return evaluated(
            state,
            "binding_source_inactive"
        );
    }

    const ability = effectiveAbility(target);

    if (ability === null) {
        return held("binding_target_ability_unknown");
    }

    // Duration decreases even when damage is prevented.
    effect.duration--;

    if (ability === "magicguard") {
        return evaluated(
            state,
            "binding_damage_prevented_magic_guard"
        );
    }

    // Showdown uses baseMaxhp, not an assumed modified HP.
    const baseMaxHP = target.baseMaxHP;

    if (
        !Number.isInteger(baseMaxHP) ||
        baseMaxHP < 1 ||
        baseMaxHP > 714
    ) {
        return held("binding_base_max_hp_unknown");
    }

    const damage = Math.max(
        1,
        Math.floor(baseMaxHP / 16)
    );

    setHP(
        target,
        target.currentHP - damage
    );

    if (target.currentHP === 0) {
        clearBinding(target);

        return evaluated(
            state,
            "binding_damage_fainted"
        );
    }

    return evaluated(
        state,
        "binding_damage"
    );
}

module.exports = {
    BINDING_MOVES,
    createBindingResidualEvents,
    resolveBindingResidualEvent
};
