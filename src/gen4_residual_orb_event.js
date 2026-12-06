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

const ORBS = Object.freeze([
    "flameorb","toxicorb"
]);

const PASSIVE_ITEMS = Object.freeze([
    "",
    "leftovers","blacksludge",
    "choiceband","choicespecs",
    "choicescarf","focussash",
    "lifeorb","bigroot","gripclaw"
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

function createOrbResidualEvents(order) {
    if (
        !Array.isArray(order) ||
        order.length !== 2 ||
        new Set(order).size !== 2 ||
        !SIDES.every(side => order.includes(side))
    ) {
        throw new Error("Invalid orb event order");
    }

    return order.map(side => ({
        id:"orb_residual_" + side,
        order:10,
        subOrder:20,
        mode:"individual",
        side
    }));
}

function effectiveAbility(p) {
    return resolveResidualEffectiveAbility(p);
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
        p.typesChanged &&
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

function effectiveWeather(state) {
    const field = state.field;

    if (
        !field ||
        typeof field.weather !== "string"
    ) {
        return null;
    }

    const aliases = {
        raindance:"rain",
        sunnyday:"sun",
        sand:"sandstorm",
        "":"none"
    };

    let weather = id(field.weather);
    weather = aliases[weather] ?? weather;

    if (
        !["none","rain","sun","sandstorm","hail"]
            .includes(weather)
    ) {
        return null;
    }

    if (weather === "none") {
        return "none";
    }

    if (
        field.weatherExpiresThisTurn ||
        field.weatherSuppressed === "unknown"
    ) {
        return null;
    }

    if (field.weatherSuppressed === true) {
        return "none";
    }

    for (const side of SIDES) {
        const p = state[side];

        if (!p || p.currentHP === 0) {
            continue;
        }

        const ability = effectiveAbility(p);

        if (ability === null) {
            return null;
        }

        if (
            ["cloudnine","airlock"]
                .includes(ability)
        ) {
            return "none";
        }
    }

    return weather;
}

function resolveOrbResidualEvent(input) {
    if (
        !input ||
        !input.event ||
        !input.state
    ) {
        throw new Error("Invalid orb event input");
    }

    const event = input.event;

    if (
        !SIDES.includes(event.side) ||
        event.id !== "orb_residual_" + event.side ||
        event.order !== 10 ||
        event.subOrder !== 20 ||
        event.mode !== "individual"
    ) {
        return held("unsupported_orb_event");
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
        throw new Error("Invalid orb event HP");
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

    if (PASSIVE_ITEMS.includes(item) || SUPPORTED_BERRIES.includes(item)) {
        return resolved(
            state,"no_orb_effect"
        );
    }

    if (!ORBS.includes(item)) {
        return held(
            "orb_phase_item_pending:" + item
        );
    }

    const ability = effectiveAbility(p);

    if (ability === null) {
        return held("effective_ability_unknown");
    }

    const suppression = [
        p.itemSuppressed,
        p.embargo,
        p.volatiles?.embargo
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
            state,"orb_suppressed"
        );
    }

    if (p.statusKnown === false) {
        return held("status_unknown");
    }

    if (
        p.status === undefined &&
        p.config?.status === undefined
    ) {
        return held("status_unknown");
    }

    if (
        p.status !== undefined &&
        p.config?.status !== undefined &&
        id(p.status) !== id(p.config.status)
    ) {
        return held("status_state_conflict");
    }

    const status = id(
        p.status ?? p.config?.status
    );

    if (
        !["","brn","psn","tox","par","slp","frz"]
            .includes(status)
    ) {
        return held("unsupported_status");
    }

    if (status) {
        return resolved(
            state,"existing_status_prevents_orb"
        );
    }

    const types = effectiveTypes(p);

    if (types === null) {
        return held("effective_types_unknown");
    }

    const weather = effectiveWeather(state);

    if (weather === null) {
        return held("effective_weather_unknown");
    }

    // Safeguard and other external status-prevention
    // interactions require separate reference tests.
    if (
        p.statusPrevention ||
        p.statusImmunityUnknown ||
        state.field?.statusPreventionUnknown
    ) {
        return held(
            "external_status_prevention_pending"
        );
    }

    // Reuse the existing orb activation calculation.
    // Only status fields are projected back.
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

    // Avoid unrelated weather recovery or damage.
    // Only Leaf Guard needs sunlight in this phase.
    const isolatedWeather =
        ability === "leafguard" &&
        weather === "sun"
            ? "sun"
            : "none";

    const result = predictEndTurnV06(
        isolated,{
            weather:isolatedWeather
        }
    );

    if (
        result.outcomes.length !== 1 ||
        result.probabilitySum !== 1
    ) {
        throw new Error(
            "Unexpected orb-only distribution"
        );
    }

    const after = result.outcomes[0].state;
    const afterStatus = id(after.status);

    if (
        after.currentHP !== p.currentHP ||
        id(after.item) !== item ||
        !["","brn","tox"].includes(afterStatus)
    ) {
        throw new Error(
            "Unexpected isolated orb result"
        );
    }

    if (!afterStatus) {
        return resolved(
            state,"orb_status_prevented"
        );
    }

    p.status = afterStatus;
    p.toxicCounter = 0;
    p.sleepState = null;

    if (p.config) {
        p.config = {
            ...p.config,
            status:afterStatus,
            toxicCounter:0,
            sleepState:null
        };
    }

    return resolved(
        state,item + "_activated"
    );
}

module.exports = Object.freeze({
    createOrbResidualEvents,
    resolveOrbResidualEvent
});
