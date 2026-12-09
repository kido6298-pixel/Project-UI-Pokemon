"use strict";

const {
    resolveResidualEffectiveAbility
} = require("./gen4_residual_effective_ability");

const SIDES = Object.freeze(["own", "enemy"]);

const EFFECTS = Object.freeze({
    nightmare: 7,
    curse: 8
});

const STATUSES = Object.freeze([
    "", "brn", "psn", "tox",
    "par", "slp", "frz"
]);

function isObject(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function held(reason) {
    return {
        status: "held",
        reason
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

function validHP(pokemon) {
    return isObject(pokemon) &&
        Number.isSafeInteger(pokemon.currentHP) &&
        Number.isSafeInteger(pokemon.maxHP) &&
        pokemon.maxHP >= 1 &&
        pokemon.maxHP <= 714 &&
        pokemon.currentHP >= 0 &&
        pokemon.currentHP <= pokemon.maxHP;
}

function validPokemon(pokemon) {
    if (!validHP(pokemon)) {
        return false;
    }

    if (
        pokemon.config !== undefined &&
        pokemon.config !== null &&
        !isObject(pokemon.config)
    ) {
        return false;
    }

    if (
        pokemon.volatiles !== undefined &&
        !isObject(pokemon.volatiles)
    ) {
        return false;
    }

    if (
        pokemon.config?.volatiles !== undefined &&
        !isObject(pokemon.config.volatiles)
    ) {
        return false;
    }

    if (
        pokemon.fainted !== undefined &&
        (
            typeof pokemon.fainted !== "boolean" ||
            pokemon.fainted !==
                (pokemon.currentHP === 0)
        )
    ) {
        return false;
    }

    if (
        pokemon.config?.curHP !== undefined &&
        pokemon.config.curHP !== pokemon.currentHP
    ) {
        return false;
    }

    return true;
}

function validState(state) {
    return isObject(state) &&
        isObject(state.field) &&
        SIDES.every(side =>
            validPokemon(state[side])
        );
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

    if (!isObject(value)) {
        return null;
    }

    if (
        value.known === false ||
        value.status === "unknown"
    ) {
        return null;
    }

    if (typeof value.active !== "boolean") {
        return null;
    }

    return value.active;
}

function readEffect(pokemon, effect) {
    const values = [];

    if (pokemon.volatilesKnown === false) {
        return null;
    }

    for (const container of [
        pokemon,
        pokemon.volatiles,
        pokemon.config,
        pokemon.config?.volatiles
    ]) {
        if (
            isObject(container) &&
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

function readStatus(pokemon) {
    if (pokemon.statusKnown === false) {
        return null;
    }

    const direct = pokemon.status;
    const configured = pokemon.config?.status;

    if (
        direct === undefined &&
        configured === undefined
    ) {
        return null;
    }

    if (
        direct !== undefined &&
        configured !== undefined &&
        (direct ?? "") !== (configured ?? "")
    ) {
        return null;
    }

    const status = direct ?? configured ?? "";

    return STATUSES.includes(status)
        ? status
        : null;
}

function clearEffect(pokemon, effect) {
    for (const container of [
        pokemon,
        pokemon.volatiles,
        pokemon.config,
        pokemon.config?.volatiles
    ]) {
        if (isObject(container)) {
            delete container[effect];
        }
    }
}

function createVolatileDamageResidualEvents() {
    return Object.entries(EFFECTS).flatMap(
        ([effect, subOrder]) =>
            SIDES.map(side => ({
                id: effect + "_residual_" + side,
                order: 10,
                subOrder,
                mode: "individual",
                side
            }))
    );
}

function identifyEvent(event) {
    if (
        !isObject(event) ||
        event.mode !== "individual" ||
        event.order !== 10 ||
        !SIDES.includes(event.side)
    ) {
        return null;
    }

    const allowed = [
        "id", "order", "subOrder",
        "mode", "side"
    ];

    if (
        Object.keys(event).length !== allowed.length ||
        Object.keys(event).some(
            key => !allowed.includes(key)
        )
    ) {
        return null;
    }

    for (const [effect, subOrder] of
        Object.entries(EFFECTS)) {

        if (
            event.id ===
                effect + "_residual_" + event.side &&
            event.subOrder === subOrder
        ) {
            return effect;
        }
    }

    return null;
}

function resolveVolatileDamageResidualEvent(input) {
    if (
        !isObject(input) ||
        !validState(input.state)
    ) {
        return held("invalid_volatile_damage_state");
    }

    const effect = identifyEvent(input.event);

    if (effect === null) {
        return held("unsupported_volatile_damage_event");
    }

    const state = structuredClone(input.state);
    const pokemon = state[input.event.side];

    if (pokemon.currentHP === 0) {
        return resolved(
            state,
            "volatile_damage_target_fainted"
        );
    }

    if (
        pokemon.active !== undefined &&
        typeof pokemon.active !== "boolean"
    ) {
        return held("target_active_state_unknown");
    }

    if (pokemon.active === false) {
        return resolved(
            state,
            "volatile_damage_target_inactive"
        );
    }

    const active = readEffect(pokemon, effect);

    if (active === null) {
        return held("volatile_damage_effect_unknown");
    }

    if (!active) {
        return resolved(
            state,
            effect + "_not_active"
        );
    }

    // Nightmare's residual callback itself does not
    // check sleep. Natural status/volatile lifecycle
    // must be reconciled at the appropriate boundary.

    const ability =
        resolveResidualEffectiveAbility(pokemon);

    if (ability === null) {
        return held("effective_ability_unknown");
    }

    if (ability === "magicguard") {
        return resolved(
            state,
            effect + "_magic_guard"
        );
    }

    if (
        !Number.isSafeInteger(pokemon.baseMaxHP) ||
        pokemon.baseMaxHP < 1 ||
        pokemon.baseMaxHP > 714
    ) {
        return held("base_max_hp_unknown");
    }

    const damage = Math.max(
        1,
        Math.floor(pokemon.baseMaxHP / 4)
    );

    pokemon.currentHP = Math.max(
        0,
        pokemon.currentHP - damage
    );

    pokemon.fainted = pokemon.currentHP === 0;

    if (isObject(pokemon.config)) {
        pokemon.config.curHP = pokemon.currentHP;
    }

    // Faint lifecycle cleanup is deliberately separate
    // from the residual damage callback.

    return resolved(
        state,
        effect + "_damage"
    );
}

function reconcileNightmareAfterStatusChange(input) {
    if (
        !isObject(input) ||
        !SIDES.includes(input.side) ||
        !validState(input.before) ||
        !validState(input.after)
    ) {
        return held("invalid_status_transition");
    }

    if (input.transitionConfirmed !== true) {
        return held("status_transition_unconfirmed");
    }

    const before = input.before[input.side];
    const after = input.after[input.side];

    if (
        typeof before.memberId !== "string" ||
        !before.memberId.trim() ||
        before.memberId !== after.memberId
    ) {
        return held("member_identity_unconfirmed");
    }

    if (
        before.currentHP === 0 ||
        after.currentHP === 0 ||
        before.active !== true ||
        after.active !== true
    ) {
        return held("status_lifecycle_scope_unknown");
    }

    const beforeStatus = readStatus(before);
    const afterStatus = readStatus(after);

    if (
        beforeStatus === null ||
        afterStatus === null
    ) {
        return held("major_status_unknown");
    }

    const beforeEffect = readEffect(
        before,
        "nightmare"
    );

    const afterEffect = readEffect(
        after,
        "nightmare"
    );

    if (
        beforeEffect === null ||
        afterEffect === null
    ) {
        return held("nightmare_state_unknown");
    }

    const state = structuredClone(input.after);

    if (
        beforeStatus === "slp" &&
        afterStatus === "" &&
        beforeEffect
    ) {
        clearEffect(
            state[input.side],
            "nightmare"
        );

        return resolved(
            state,
            "nightmare_removed_after_sleep_cure"
        );
    }

    if (
        afterEffect &&
        afterStatus !== "slp"
    ) {
        return held(
            "nightmare_lifecycle_inconsistent"
        );
    }

    return resolved(
        state,
        "nightmare_lifecycle_unchanged"
    );
}

module.exports = Object.freeze({
    createVolatileDamageResidualEvents,
    resolveVolatileDamageResidualEvent,
    reconcileNightmareAfterStatusChange
});
