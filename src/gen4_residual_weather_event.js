"use strict";

const {Dex} = require("pokemon-showdown");

const {
    predictEndTurnV06
} = require("./end_turn_v06");

const {
    SUPPORTED_BERRIES
} = require("./gen4_berry_eligibility");

const dex = Dex.mod("gen4");

const SIDES = Object.freeze(["own","enemy"]);

const WEATHER_ALIASES = Object.freeze({
    "":"none",
    none:"none",
    rain:"rain",
    raindance:"rain",
    sun:"sun",
    sunnyday:"sun",
    sand:"sandstorm",
    sandstorm:"sandstorm",
    hail:"hail"
});

const TYPES = Object.freeze([
    "Normal","Fire","Water","Electric",
    "Grass","Ice","Fighting","Poison",
    "Ground","Flying","Psychic","Bug",
    "Rock","Ghost","Dragon","Dark","Steel"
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

function createWeatherResidualEvent() {
    return {
        id:"weather_residual",
        order:8,
        subOrder:0,
        mode:"atomic",
        side:null
    };
}

function effectiveAbility(p) {
    const direct = p.ability;
    const configured = p.config?.ability;

    if (
        direct !== undefined &&
        configured !== undefined &&
        id(direct) !== id(configured)
    ) {
        return null;
    }

    if (
        p.abilitySuppressed === true ||
        p.abilitySuppressed === "unknown" ||
        p.gastroacid === true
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

function validateHP(p) {
    if (
        !p ||
        !Number.isSafeInteger(p.currentHP) ||
        !Number.isSafeInteger(p.maxHP) ||
        p.maxHP < 1 ||
        p.maxHP > 714 ||
        p.currentHP < 0 ||
        p.currentHP > p.maxHP
    ) {
        throw new Error("Invalid weather event HP");
    }
}

function synchronizeHP(p,hp) {
    p.currentHP = hp;
    p.fainted = hp === 0;

    if (p.config) {
        p.config = {
            ...p.config,
            curHP:hp
        };
    }
}

function clearStatus(p) {
    p.status = "";
    p.toxicCounter = 0;
    p.sleepState = null;

    if (p.config) {
        p.config = {
            ...p.config,
            status:"",
            toxicCounter:0,
            sleepState:null
        };
    }
}

function weatherOnly(p,ability,types,weather) {
    // Isolate weather from all other end-turn effects.
    // Do not pass the original item or status.
    const isolated = {
        species:p.species,
        currentHP:p.currentHP,
        maxHP:p.maxHP,
        ability,
        types,
        item:"",
        status:"",
        toxicCounter:0,
        confusion:false
    };

    const result = predictEndTurnV06(
        isolated,
        {
            weather,
            weatherSuppressed:false
        }
    );

    if (
        result.outcomes.length !== 1 ||
        result.probabilitySum !== 1
    ) {
        throw new Error(
            "Unexpected weather-only distribution"
        );
    }

    let hp = result.outcomes[0].state.currentHP;

    // Solar Power is absent from the existing helper.
    if (
        weather === "sun" &&
        ability === "solarpower"
    ) {
        hp = Math.max(
            0,
            hp - Math.max(
                1,Math.floor(p.maxHP/8)
            )
        );
    }

    return hp;
}

function resolveWeatherResidualEvent(input) {
    if (
        !input ||
        !input.event ||
        !input.state
    ) {
        throw new Error("Invalid weather event input");
    }

    const event = input.event;

    if (
        event.id !== "weather_residual" ||
        event.order !== 8 ||
        event.subOrder !== 0 ||
        event.mode !== "atomic" ||
        event.side !== null
    ) {
        return held("unsupported_weather_event");
    }

    const state = structuredClone(input.state);

    for (const side of SIDES) {
        validateHP(state[side]);
    }

    if (
        !state.field ||
        typeof state.field !== "object"
    ) {
        throw new Error("Missing field");
    }

    const rawWeather = state.field.weather;

    if (typeof rawWeather !== "string") {
        return held("weather_unknown");
    }

    const weather = WEATHER_ALIASES[id(rawWeather)];

    if (weather === undefined) {
        return held("unsupported_weather");
    }

    if (weather === "none") {
        return resolved(state,"no_weather");
    }

    // Duration handling belongs to a later event layer.
    // Never silently apply weather on an expiration turn.
    if (
        state.field.weatherExpiresThisTurn === true ||
        state.field.weatherExpiresThisTurn === "unknown" ||
        state.field.weatherTurnsRemaining === 1
    ) {
        return held("weather_expiration_pending");
    }

    if (
        state.field.weatherSuppressed !== undefined &&
        typeof state.field.weatherSuppressed !== "boolean"
    ) {
        return held("weather_suppression_unknown");
    }

    if (state.field.weatherSuppressed === true) {
        return resolved(state,"weather_suppressed");
    }

    const abilities = {};
    const types = {};

    for (const side of SIDES) {
        const p = state[side];

        if (p.currentHP === 0) continue;

        abilities[side] = effectiveAbility(p);

        if (abilities[side] === null) {
            return held(
                "effective_ability_unknown:" + side
            );
        }
    }

    // Suppression is evaluated from living active Pokemon.
    if (
        Object.values(abilities).some(
            a => ["cloudnine","airlock"].includes(a)
        )
    ) {
        return resolved(
            state,"weather_suppressed_by_ability"
        );
    }

    for (const side of SIDES) {
        const p = state[side];

        if (p.currentHP === 0) continue;

        types[side] = effectiveTypes(p);

        if (types[side] === null) {
            return held(
                "effective_types_unknown:" + side
            );
        }
    }

    // This adapter does not resolve weather-triggered
    // item interruptions or healing prevention.
    for (const side of SIDES) {
        const p = state[side];

        if (p.currentHP === 0) continue;

        if (
            p.healBlock === true ||
            p.healblock === true ||
            p.healBlock === "unknown"
        ) {
            return held(
                "weather_healing_prevention_pending"
            );
        }

        const item = id(p.item ?? p.config?.item);

        if (
            item &&
            ![
                "leftovers",
                "blacksludge",
                "choiceband",
                "choicespecs",
                "choicescarf",
                "focussash",
                "lifeorb",
                "bigroot",
                "flameorb",
                "toxicorb",
                ...SUPPORTED_BERRIES
            ].includes(item)
        ) {
            return held(
                "weather_item_interaction_pending:" + item
            );
        }
    }

    // Both weather effects belong to one terminal boundary.
    for (const side of SIDES) {
        const p = state[side];

        if (p.currentHP === 0) continue;

        const ability = abilities[side];

        const hp = weatherOnly(
            p,ability,types[side],weather
        );

        synchronizeHP(p,hp);

        if (
            hp > 0 &&
            weather === "rain" &&
            ability === "hydration" &&
            p.status
        ) {
            clearStatus(p);
        }
    }

    return resolved(
        state,"weather_residual_completed"
    );
}

module.exports = Object.freeze({
    createWeatherResidualEvent,
    resolveWeatherResidualEvent
});
