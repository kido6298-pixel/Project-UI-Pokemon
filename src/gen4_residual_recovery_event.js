"use strict";

const { Dex } = require("pokemon-showdown");

const dex = Dex.mod("gen4");

const SIDES = Object.freeze(["own", "enemy"]);

const EFFECTS = Object.freeze([
    Object.freeze({ id: "ingrain", subOrder: 1 }),
    Object.freeze({ id: "aquaring", subOrder: 2 }),
    Object.freeze({ id: "leechseed", subOrder: 5 })
]);

const SAFE_ITEMS = new Set([
    "",
    "bigroot",
    "leftovers",
    "blacksludge",
    "choiceband",
    "choicespecs",
    "choicescarf",
    "focussash",
    "lifeorb",
    "flameorb",
    "toxicorb",
    "gripclaw",
    "shedshell"
]);

function id(value) {
    return String(value ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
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

function opposite(side) {
    return side === "own" ? "enemy" : "own";
}

function validateOrder(order) {
    if (
        !Array.isArray(order) ||
        order.length !== 2 ||
        new Set(order).size !== 2 ||
        !SIDES.every(side => order.includes(side))
    ) {
        throw new Error("Invalid recovery event order");
    }
}

function createRecoveryResidualEvents(order) {
    validateOrder(order);

    return EFFECTS.flatMap(effect =>
        order.map(side => ({
            id: effect.id + "_" + side,
            order: 10,
            subOrder: effect.subOrder,
            mode: "individual",
            side
        }))
    );
}

function validateHP(pokemon) {
    if (
        !pokemon ||
        !Number.isSafeInteger(pokemon.currentHP) ||
        !Number.isSafeInteger(pokemon.maxHP) ||
        pokemon.maxHP < 1 ||
        pokemon.maxHP > 714 ||
        pokemon.currentHP < 0 ||
        pokemon.currentHP > pokemon.maxHP
    ) {
        throw new Error("Invalid recovery event HP");
    }
}

function effectiveAbility(pokemon) {
    const direct = pokemon.ability;
    const configured = pokemon.config?.ability;

    if (
        direct !== undefined &&
        configured !== undefined &&
        id(direct) !== id(configured)
    ) {
        return null;
    }

    if (
        pokemon.abilitySuppressed === true ||
        pokemon.abilitySuppressed === "unknown" ||
        pokemon.gastroacid === true ||
        pokemon.volatiles?.gastroacid
    ) {
        return null;
    }

    const value = direct ?? configured;

    if (typeof value !== "string" || !id(value)) {
        return null;
    }

    const ability = dex.abilities.get(value);

    if (!ability.exists || ability.gen > 4) {
        return null;
    }

    return ability.id;
}

function effectiveItem(pokemon) {
    const direct = pokemon.item;
    const configured = pokemon.config?.item;

    if (
        direct !== undefined &&
        configured !== undefined &&
        id(direct) !== id(configured)
    ) {
        return null;
    }

    const value = direct ?? configured;

    if (typeof value !== "string") {
        return null;
    }

    const item = id(value);

    if (!SAFE_ITEMS.has(item)) {
        return null;
    }

    if (
        pokemon.itemSuppressed === true ||
        pokemon.itemSuppressed === "unknown" ||
        pokemon.embargo === true ||
        pokemon.volatiles?.embargo
    ) {
        return null;
    }

    const ability = effectiveAbility(pokemon);

    if (ability === null) {
        return null;
    }

    if (ability === "klutz") {
        return "";
    }

    return item;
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
        typeof value === "object" &&
        !Array.isArray(value)
    ) {
        if (value.active === false) {
            return false;
        }

        if (
            value.active === "unknown" ||
            value.status === "unknown"
        ) {
            return null;
        }

        return true;
    }

    return null;
}

function readEffect(pokemon, effect) {
    const aliases = {
        ingrain: ["ingrain"],
        aquaring: ["aquaring", "aquaRing"],
        leechseed: ["leechseed", "leechSeed"],
        healblock: ["healblock", "healBlock"]
    };

    const values = [];

    for (const key of aliases[effect]) {
        if (pokemon[key] !== undefined) {
            values.push(readFlag(pokemon[key]));
        }

        if (pokemon.volatiles?.[key] !== undefined) {
            values.push(readFlag(pokemon.volatiles[key]));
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

function readSeedRecipient(pokemon, side) {
    const expected = opposite(side);

    const values = [
        pokemon.leechSeedSourceSide,
        pokemon.leechseedSourceSide,
        pokemon.leechSeed?.sourceSide,
        pokemon.leechseed?.sourceSide,
        pokemon.volatiles?.leechseed?.sourceSide,
        pokemon.volatiles?.leechSeed?.sourceSide
    ].filter(value => value !== undefined);

    if (
        values.length === 0 ||
        values.some(value => value !== expected)
    ) {
        return null;
    }

    return expected;
}

function baseAmount(maxHP, divisor) {
    return Math.max(1, Math.floor(maxHP / divisor));
}

function rootAmount(amount, item) {
    if (item !== "bigroot") {
        return amount;
    }

    // Gen 4 reference: multiply by 1.3 and truncate.
    return Math.max(
        1,
        Math.floor(amount * 13 / 10)
    );
}

function setHP(pokemon, hp) {
    pokemon.currentHP = Math.max(
        0,
        Math.min(pokemon.maxHP, hp)
    );

    pokemon.fainted = pokemon.currentHP === 0;

    if (pokemon.config) {
        pokemon.config = {
            ...pokemon.config,
            curHP: pokemon.currentHP
        };
    }
}

function resolveSelfRecovery(state, side, effect) {
    const pokemon = state[side];

    // Gen 4 Heal Block does not prevent Ingrain or Aqua Ring.

    const item = effectiveItem(pokemon);

    if (item === null) {
        return held("recovery_item_or_ability_unknown:" + side);
    }

    const amount = rootAmount(
        baseAmount(pokemon.maxHP, 16),
        item
    );

    setHP(pokemon, pokemon.currentHP + amount);

    return resolved(state, effect + "_recovery");
}

function resolveLeechSeed(state, side) {
    const target = state[side];

    const recipientSide = readSeedRecipient(target, side);

    if (recipientSide === null) {
        return held("leech_seed_source_slot_unknown");
    }

    const recipient = state[recipientSide];

    if (recipient.currentHP === 0) {
        return resolved(state, "leech_seed_no_living_recipient");
    }

    const targetAbility = effectiveAbility(target);
    const recipientAbility = effectiveAbility(recipient);

    if (
        targetAbility === null ||
        recipientAbility === null
    ) {
        return held("leech_seed_effective_ability_unknown");
    }

    if (targetAbility === "magicguard") {
        return resolved(state, "leech_seed_magic_guard");
    }

    const targetItem = effectiveItem(target);
    const recipientItem = effectiveItem(recipient);

    if (
        targetItem === null ||
        recipientItem === null
    ) {
        return held("leech_seed_item_interaction_pending");
    }

    const healBlock = readEffect(recipient, "healblock");

    if (healBlock === null) {
        return held("leech_seed_heal_block_unknown");
    }

    // Gen 4 Heal Block prevents the seed transfer before
    // Liquid Ooze can reverse it into damage.

    const damage = Math.min(
        target.currentHP,
        baseAmount(target.maxHP, 8)
    );

    const recovery = rootAmount(damage, recipientItem);

    setHP(target, target.currentHP - damage);

    if (healBlock) {
        return resolved(state, "leech_seed_recovery_blocked");
    }

    if (targetAbility === "liquidooze") {
        if (recipientAbility === "magicguard") {
            return resolved(
                state,
                "leech_seed_liquid_ooze_magic_guard"
            );
        }

        setHP(
            recipient,
            recipient.currentHP - recovery
        );

        return resolved(state, "leech_seed_liquid_ooze");
    }

    setHP(
        recipient,
        recipient.currentHP + recovery
    );

    return resolved(state, "leech_seed_transfer");
}

function resolveRecoveryResidualEvent(input) {
    if (!input || !input.event || !input.state) {
        throw new Error("Invalid recovery event input");
    }

    const event = input.event;

    if (
        event.mode !== "individual" ||
        !SIDES.includes(event.side) ||
        event.order !== 10
    ) {
        return held("unsupported_recovery_event");
    }

    const effect = EFFECTS.find(candidate =>
        event.id === candidate.id + "_" + event.side &&
        event.subOrder === candidate.subOrder
    );

    if (!effect) {
        return held("unsupported_recovery_event");
    }

    const state = structuredClone(input.state);

    for (const side of SIDES) {
        validateHP(state[side]);
    }

    const pokemon = state[event.side];

    if (pokemon.currentHP === 0) {
        return resolved(state, "target_already_fainted");
    }

    const active = readEffect(pokemon, effect.id);

    if (active === null) {
        return held("recovery_effect_state_unknown");
    }

    if (!active) {
        return resolved(state, "no_" + effect.id);
    }

    if (effect.id === "leechseed") {
        // One resolver transaction includes both HP changes.
        // The scheduler checks terminal state after the callback.
        return resolveLeechSeed(state, event.side);
    }

    return resolveSelfRecovery(
        state,
        event.side,
        effect.id
    );
}

module.exports = Object.freeze({
    createRecoveryResidualEvents,
    resolveRecoveryResidualEvent
});
