"use strict";

const SIDES = Object.freeze(["own", "enemy"]);

const EFFECTS = Object.freeze([
    "nightmare",
    "curse"
]);

const SWITCH_KINDS = Object.freeze([
    "voluntary",
    "forced",
    "replacement",
    "baton_pass"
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

function validMember(pokemon) {
    if (
        !isObject(pokemon) ||
        typeof pokemon.memberId !== "string" ||
        !pokemon.memberId.trim() ||
        pokemon.memberId.length > 256 ||
        !Number.isSafeInteger(pokemon.currentHP) ||
        !Number.isSafeInteger(pokemon.maxHP) ||
        pokemon.maxHP < 1 ||
        pokemon.maxHP > 714 ||
        pokemon.currentHP < 0 ||
        pokemon.currentHP > pokemon.maxHP ||
        typeof pokemon.active !== "boolean"
    ) {
        return false;
    }

    if (
        pokemon.fainted !== undefined &&
        pokemon.fainted !==
            (pokemon.currentHP === 0)
    ) {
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
        pokemon.config?.curHP !== undefined &&
        pokemon.config.curHP !== pokemon.currentHP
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

    return true;
}

function validState(state) {
    return isObject(state) &&
        isObject(state.field) &&
        SIDES.every(side =>
            validMember(state[side])
        );
}

function containers(pokemon) {
    return [
        pokemon,
        pokemon.volatiles,
        pokemon.config,
        pokemon.config?.volatiles
    ].filter(isObject);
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

    const values = [];

    for (const container of containers(pokemon)) {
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

function clearEffect(pokemon, effect) {
    for (const container of containers(pokemon)) {
        delete container[effect];
    }
}

function copyCurse(outgoing, incoming) {
    const source =
        outgoing.volatiles?.curse ??
        outgoing.curse ??
        outgoing.config?.volatiles?.curse ??
        outgoing.config?.curse;

    clearEffect(incoming, "curse");

    if (!isObject(incoming.volatiles)) {
        incoming.volatiles = {};
    }

    const value = isObject(source)
        ? structuredClone(source)
        : {active: true};

    incoming.volatiles.curse = value;

    if (isObject(incoming.config?.volatiles)) {
        incoming.config.volatiles.curse =
            structuredClone(value);
    }
}

function reconcileVolatileDamageAfterSwitch(input) {
    if (!exactKeys(input, [
        "before",
        "after",
        "side",
        "switchKind",
        "switchConfirmed",
        "volatileTransfer"
    ])) {
        return held("invalid_switch_input");
    }

    if (
        !SIDES.includes(input.side) ||
        !SWITCH_KINDS.includes(input.switchKind) ||
        !validState(input.before) ||
        !validState(input.after)
    ) {
        return held("invalid_switch_state");
    }

    if (input.switchConfirmed !== true) {
        return held("switch_unconfirmed");
    }

    const baton = input.switchKind === "baton_pass";

    if (input.volatileTransfer !== baton) {
        return held("volatile_transfer_unconfirmed");
    }

    const side = input.side;
    const opposite =
        side === "own" ? "enemy" : "own";

    const outgoing = input.before[side];
    const incoming = input.after[side];

    if (
        outgoing.memberId === incoming.memberId ||
        input.before[opposite].memberId !==
            input.after[opposite].memberId
    ) {
        return held("switch_identity_mismatch");
    }

    if (
        incoming.currentHP === 0 ||
        incoming.active !== true
    ) {
        return held("incoming_member_invalid");
    }

    if (input.switchKind === "replacement") {
        if (outgoing.currentHP !== 0) {
            return held("replacement_source_not_fainted");
        }
    } else if (
        outgoing.currentHP === 0 ||
        outgoing.active !== true
    ) {
        return held("outgoing_member_invalid");
    }

    const outgoingEffects = {};
    const incomingEffects = {};

    for (const effect of EFFECTS) {
        outgoingEffects[effect] =
            readEffect(outgoing, effect);

        incomingEffects[effect] =
            readEffect(incoming, effect);

        if (
            outgoingEffects[effect] === null ||
            incomingEffects[effect] === null
        ) {
            return held("volatile_state_unknown");
        }
    }

    // Do not silently accept an incoming effect that
    // cannot be explained by the confirmed transfer.

    if (
        incomingEffects.nightmare ||
        (
            incomingEffects.curse &&
            (!baton || !outgoingEffects.curse)
        )
    ) {
        return held("incoming_volatile_conflict");
    }

    const state = structuredClone(input.after);
    const target = state[side];

    clearEffect(target, "nightmare");
    clearEffect(target, "curse");

    if (baton && outgoingEffects.curse) {
        copyCurse(outgoing, target);

        return evaluated(
            state,
            "curse_transferred_by_baton_pass"
        );
    }

    return evaluated(
        state,
        "volatile_damage_effects_not_transferred"
    );
}

function reconcileVolatileDamageAfterFaint(input) {
    if (!exactKeys(input, [
        "before",
        "after",
        "side",
        "faintConfirmed"
    ])) {
        return held("invalid_faint_input");
    }

    if (
        !SIDES.includes(input.side) ||
        !validState(input.before) ||
        !validState(input.after)
    ) {
        return held("invalid_faint_state");
    }

    if (input.faintConfirmed !== true) {
        return held("faint_unconfirmed");
    }

    const side = input.side;
    const opposite =
        side === "own" ? "enemy" : "own";

    const before = input.before[side];
    const after = input.after[side];

    if (
        before.memberId !== after.memberId ||
        input.before[opposite].memberId !==
            input.after[opposite].memberId
    ) {
        return held("faint_identity_mismatch");
    }

    if (
        before.currentHP === 0 ||
        after.currentHP !== 0 ||
        after.fainted !== true
    ) {
        return held("faint_transition_invalid");
    }

    for (const effect of EFFECTS) {
        if (
            readEffect(before, effect) === null ||
            readEffect(after, effect) === null
        ) {
            return held("faint_volatile_state_unknown");
        }
    }

    const state = structuredClone(input.after);

    for (const effect of EFFECTS) {
        clearEffect(state[side], effect);
    }

    return evaluated(
        state,
        "fainted_member_volatile_damage_cleared"
    );
}

module.exports = Object.freeze({
    reconcileVolatileDamageAfterSwitch,
    reconcileVolatileDamageAfterFaint
});
