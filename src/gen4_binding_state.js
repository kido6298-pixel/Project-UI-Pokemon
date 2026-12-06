"use strict";

const { Dex } = require("pokemon-showdown");

const {
    BINDING_MOVES
} = require("./gen4_residual_binding_event");

const dex = Dex.mod("gen4");
const SIDES = ["own", "enemy"];

function object(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function id(value) {
    return typeof value === "string"
        ? value.toLowerCase().replace(/[^a-z0-9]/g, "")
        : null;
}

function opposite(side) {
    return side === "own" ? "enemy" : "own";
}

function validIdentity(value) {
    return typeof value === "string" &&
        value.trim().length > 0 &&
        value.length <= 256;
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

function validState(state) {
    return object(state) &&
        validHP(state.own) &&
        validHP(state.enemy) &&
        object(state.field);
}

function held(reason) {
    return {
        status: "held",
        reason,
        outcomes: [],
        diagnosticOnly: true,
        executionAuthorized: false
    };
}

function evaluated(outcomes, reason) {
    return {
        status: "evaluated",
        reason,
        outcomes,
        probabilitySum: outcomes.reduce(
            (sum, entry) => sum + entry.probability,
            0
        ),
        diagnosticOnly: true,
        executionAuthorized: false,
        productionSelectionAuthorized: false
    };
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

    if (object(value)) {
        if (
            value.known === false ||
            value.active === "unknown"
        ) {
            return null;
        }

        return value.active !== false;
    }

    return null;
}

function readAbility(pokemon) {
    if (pokemon.abilityKnown === false) {
        return null;
    }

    const suppression = [
        pokemon.abilitySuppressed,
        pokemon.volatiles?.gastroacid
    ].map(readFlag);

    if (
        suppression.includes(null) ||
        suppression.includes(true)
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

function readEffectiveItem(pokemon) {
    if (pokemon.itemKnown === false) {
        return { known: false };
    }

    const direct = pokemon.item;
    const configured = pokemon.config?.item;

    if (
        direct !== undefined &&
        configured !== undefined &&
        id(direct) !== id(configured)
    ) {
        return { known: false };
    }

    const item = id(direct ?? configured);

    if (item === null) {
        return { known: false };
    }

    if (item !== "") {
        const entry = dex.items.get(item);

        if (!entry.exists || entry.gen > 4) {
            return { known: false };
        }
    }

    const suppression = [
        pokemon.itemSuppressed,
        pokemon.embargo,
        pokemon.volatiles?.embargo
    ].map(readFlag);

    if (suppression.includes(null)) {
        return { known: false };
    }

    if (suppression.includes(true)) {
        return {
            known: true,
            item: "",
            suppressed: true
        };
    }

    if (item === "") {
        return {
            known: true,
            item: "",
            suppressed: false
        };
    }

    const ability = readAbility(pokemon);

    if (ability === null) {
        return { known: false };
    }

    return {
        known: true,
        item: ability === "klutz" ? "" : item,
        suppressed: ability === "klutz"
    };
}

function readBinding(pokemon) {
    if (
        pokemon.bindingKnown === false ||
        pokemon.binding !== undefined ||
        pokemon.partiallytrapped !== undefined ||
        pokemon.partiallyTrapped !== undefined
    ) {
        return { known: false };
    }

    if (
        pokemon.volatiles !== undefined &&
        !object(pokemon.volatiles)
    ) {
        return { known: false };
    }

    const effect = pokemon.volatiles?.partiallytrapped;

    if (
        effect === undefined ||
        effect === null ||
        effect === false
    ) {
        return {
            known: true,
            active: false
        };
    }

    if (!object(effect) || effect.known === false) {
        return { known: false };
    }

    if (effect.active === false) {
        return {
            known: true,
            active: false
        };
    }

    if (effect.active !== true) {
        return { known: false };
    }

    return {
        known: true,
        active: true,
        effect
    };
}

function getBindingDurationDistribution(source) {
    if (!validHP(source) || source.currentHP === 0) {
        return held("binding_source_invalid");
    }

    const item = readEffectiveItem(source);

    if (!item.known) {
        return held("binding_source_item_unknown");
    }

    const outcomes = item.item === "gripclaw"
        ? [{
            duration: 6,
            damageTurns: 5,
            probability: 1
        }]
        : [3, 4, 5, 6].map(duration => ({
            duration,
            damageTurns: duration - 1,
            probability: 0.25
        }));

    return evaluated(
        outcomes,
        item.item === "gripclaw"
            ? "binding_grip_claw_duration"
            : "binding_standard_duration"
    );
}

function initializeBinding(input) {
    if (
        !object(input) ||
        !validState(input.state) ||
        !SIDES.includes(input.sourceSide) ||
        !BINDING_MOVES.includes(id(input.move))
    ) {
        return held("binding_initialization_invalid");
    }

    if (input.applicationConfirmed !== true) {
        return held("binding_application_unconfirmed");
    }

    const state = input.state;
    const sourceSide = input.sourceSide;
    const targetSide = opposite(sourceSide);

    const source = state[sourceSide];
    const target = state[targetSide];

    if (
        source.currentHP === 0 ||
        target.currentHP === 0 ||
        source.fainted === true ||
        target.fainted === true
    ) {
        return held("binding_participant_fainted");
    }

    if (
        source.active !== true ||
        target.active !== true ||
        !validIdentity(source.memberId) ||
        !validIdentity(target.memberId) ||
        !Number.isInteger(source.activeTurns) ||
        source.activeTurns < 0
    ) {
        return held("binding_participant_identity_unknown");
    }

    const existing = readBinding(target);

    if (!existing.known) {
        return held("binding_target_state_unknown");
    }

    // Gen 4 Showdown reference: an existing partial
    // trapping effect is not refreshed by another
    // application from the same active source.
    if (existing.active) {
        const effect = existing.effect;

        if (
            effect.sourceSide !== sourceSide ||
            !validIdentity(effect.sourceMemberId) ||
            effect.sourceMemberId !== source.memberId ||
            !Number.isInteger(effect.duration) ||
            effect.duration < 1 ||
            effect.duration > 6 ||
            !BINDING_MOVES.includes(id(effect.move)) ||
            effect.boundDivisor !== 16
        ) {
            return held(
                "binding_reapplication_context_unknown"
            );
        }

        return evaluated(
            [{
                state: structuredClone(state),
                duration: effect.duration,
                damageTurns: effect.duration - 1,
                probability: 1
            }],
            "binding_reapplication_preserved"
        );
    }

    const distribution =
        getBindingDurationDistribution(source);

    if (distribution.status !== "evaluated") {
        return distribution;
    }

    const outcomes = distribution.outcomes.map(entry => {
        const next = structuredClone(state);
        const recipient = next[targetSide];

        recipient.volatiles ??= {};

        recipient.volatiles.partiallytrapped = {
            active: true,
            move: id(input.move),
            sourceSide,
            sourceMemberId: source.memberId,
            duration: entry.duration,
            boundDivisor: 16
        };

        return {
            state: next,
            duration: entry.duration,
            damageTurns: entry.damageTurns,
            probability: entry.probability
        };
    });

    return evaluated(
        outcomes,
        "binding_initialized"
    );
}

function evaluateBindingSwitchRestriction(input) {
    if (
        !object(input) ||
        !validState(input.state) ||
        !SIDES.includes(input.side)
    ) {
        return held("binding_switch_input_invalid");
    }

    const target = input.state[input.side];
    const source = input.state[opposite(input.side)];

    if (target.currentHP === 0) {
        return held("binding_switch_target_fainted");
    }

    const binding = readBinding(target);

    if (!binding.known) {
        return held("binding_switch_state_unknown");
    }

    function result(blocked, reason) {
        return {
            status: "evaluated",
            reason,
            blockedByBinding: blocked,
            overallSwitchLegality: null,
            diagnosticOnly: true,
            executionAuthorized: false,
            productionSelectionAuthorized: false
        };
    }

    if (!binding.active) {
        return result(
            false,
            "binding_not_active"
        );
    }

    const effect = binding.effect;

    if (
        effect.sourceSide !== opposite(input.side) ||
        !validIdentity(effect.sourceMemberId) ||
        !validIdentity(source.memberId) ||
        !Number.isInteger(effect.duration) ||
        effect.duration < 1 ||
        effect.duration > 6 ||
        !BINDING_MOVES.includes(id(effect.move)) ||
        effect.boundDivisor !== 16
    ) {
        return held("binding_switch_context_unknown");
    }

    if (
        effect.sourceMemberId !== source.memberId ||
        source.currentHP === 0 ||
        source.fainted === true ||
        source.active === false
    ) {
        return result(
            false,
            "binding_source_unavailable"
        );
    }

    if (source.active !== true) {
        return held("binding_switch_source_unknown");
    }

    const item = readEffectiveItem(target);

    if (!item.known) {
        return held("binding_switch_item_unknown");
    }

    if (item.item === "shedshell") {
        return result(
            false,
            "binding_shed_shell_bypass"
        );
    }

    return result(
        true,
        "binding_switch_restricted"
    );
}

module.exports = {
    getBindingDurationDistribution,
    initializeBinding,
    evaluateBindingSwitchRestriction
};
