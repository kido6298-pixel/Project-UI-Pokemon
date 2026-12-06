"use strict";

const {Dex} = require("pokemon-showdown");

const {
    resolveResidualEffectiveAbility
} = require("./gen4_residual_effective_ability");

const {
    predictEndTurnV06
} = require("./end_turn_v06");

const {
    SUPPORTED_BERRIES
} = require("./gen4_berry_eligibility");

const dex = Dex.mod("gen4");

const SIDES = Object.freeze(["own","enemy"]);

const TYPES = Object.freeze([
    "Normal","Fire","Water","Electric",
    "Grass","Ice","Fighting","Poison",
    "Ground","Flying","Psychic","Bug",
    "Rock","Ghost","Dragon","Dark","Steel"
]);

const INACTIVE_ITEMS = Object.freeze([
    "",
    "choiceband",
    "choicespecs",
    "choicescarf",
    "focussash",
    "lifeorb",
    "bigroot",
    "flameorb",
    "toxicorb",
    "gripclaw"
]);

function id(value) {
    return String(value ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g,"");
}

function held(reason) {
    return {status:"held",reason};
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

function createHeldItemResidualEvents(order) {
    if (
        !Array.isArray(order) ||
        order.length !== 2 ||
        new Set(order).size !== 2 ||
        !SIDES.every(side => order.includes(side))
    ) {
        throw new Error("Invalid held item order");
    }

    return order.map(side => ({
        id:"held_item_residual_" + side,
        order:10,
        subOrder:4,
        mode:"individual",
        side
    }));
}

function effectiveTypes(p) {
    const species = dex.species.get(p.species);

    if (
        !species.exists ||
        species.gen > 4 ||
        species.isNonstandard === "Future"
    ) {
        return null;
    }

    if (
        p.typesChanged === true &&
        !Array.isArray(p.types)
    ) {
        return null;
    }

    const types = p.types ?? species.types;

    if (
        !Array.isArray(types) ||
        types.length < 1 ||
        types.length > 2 ||
        new Set(types).size !== types.length ||
        !types.every(t => TYPES.includes(t))
    ) {
        return null;
    }

    return [...types];
}

function effectiveAbility(p) {
    return resolveResidualEffectiveAbility(p);
}

function resolveHeldItemResidualEvent(input) {
    if (
        !input ||
        !input.event ||
        !input.state
    ) {
        throw new Error("Invalid item event input");
    }

    const event = input.event;

    if (
        !SIDES.includes(event.side) ||
        event.id !==
            "held_item_residual_" + event.side ||
        event.order !== 10 ||
        event.subOrder !== 4 ||
        event.mode !== "individual"
    ) {
        return held("unsupported_held_item_event");
    }

    const state = structuredClone(input.state);
    const p = state[event.side];

    if (
        !p ||
        !Number.isSafeInteger(p.currentHP) ||
        !Number.isSafeInteger(p.maxHP) ||
        p.maxHP < 1 ||
        p.maxHP > 714 ||
        p.currentHP < 0 ||
        p.currentHP > p.maxHP
    ) {
        throw new Error("Invalid item event HP");
    }

    if (p.currentHP === 0) {
        return resolved(
            state,"target_already_fainted"
        );
    }

    if (
        p.item !== undefined &&
        p.config?.item !== undefined &&
        id(p.item) !== id(p.config.item)
    ) {
        return held("held_item_state_conflict");
    }

    const rawItem = p.item ?? p.config?.item;

    if (
        typeof rawItem !== "string" ||
        p.itemKnown === false
    ) {
        return held("held_item_unknown");
    }

    const item = id(rawItem);

    if (INACTIVE_ITEMS.includes(item) || SUPPORTED_BERRIES.includes(item)) {
        return resolved(
            state,"no_item_effect_at_this_order"
        );
    }

    if (
        !["leftovers","blacksludge"]
            .includes(item)
    ) {
        return held(
            "held_item_effect_pending:" + item
        );
    }

    const ability = effectiveAbility(p);

    if (ability === null) {
        return held("effective_ability_unknown");
    }

    const types = effectiveTypes(p);

    if (types === null) {
        return held("effective_types_unknown");
    }

    const suppression = [
        p.itemSuppressed,
        p.embargo,
        p.volatiles?.embargo,
        state.field?.magicRoom
    ];

    if (
        suppression.some(
            value => value === "unknown"
        )
    ) {
        return held("item_suppression_unknown");
    }

    if (
        suppression.some(Boolean) ||
        ability === "klutz"
    ) {
        return resolved(
            state,"held_item_suppressed"
        );
    }

    const heals =
        item === "leftovers" ||
        (
            item === "blacksludge" &&
            types.includes("Poison")
        );

    const healingPrevention = [
        p.healBlock,
        p.healblock,
        p.volatiles?.healblock
    ];

    if (
        heals &&
        healingPrevention.some(Boolean)
    ) {
        return held(
            "item_healing_prevention_pending"
        );
    }

    // Isolate the existing held-item calculation.
    // Weather, status, berries and orb activation
    // must not be applied here.
    const isolated = {
        species:p.species,
        currentHP:p.currentHP,
        maxHP:p.maxHP,
        types,
        ability,
        item,
        status:"",
        toxicCounter:0,
        confusion:false
    };

    const result = predictEndTurnV06(
        isolated,
        {
            weather:"none",
            weatherSuppressed:true
        }
    );

    if (
        result.outcomes.length !== 1 ||
        result.probabilitySum !== 1
    ) {
        throw new Error(
            "Unexpected item-only distribution"
        );
    }

    const after = result.outcomes[0].state;

    if (
        id(after.item) !== item ||
        after.status ||
        !Number.isSafeInteger(after.currentHP) ||
        after.currentHP < 0 ||
        after.currentHP > p.maxHP
    ) {
        throw new Error(
            "Unexpected isolated item result"
        );
    }

    p.currentHP = after.currentHP;
    p.fainted = p.currentHP === 0;

    if (p.config) {
        p.config = {
            ...p.config,
            curHP:p.currentHP
        };
    }

    return resolved(
        state,
        item + (
            heals ? "_recovery" : "_damage"
        )
    );
}

module.exports = Object.freeze({
    createHeldItemResidualEvents,
    resolveHeldItemResidualEvent
});
