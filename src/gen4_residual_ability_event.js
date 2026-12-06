"use strict";

const {
    resolveResidualEffectiveAbility
} = require("./gen4_residual_effective_ability");

const SIDES = Object.freeze(["own", "enemy"]);

const ABILITIES = Object.freeze({
    shedskin: Object.freeze({
        prefix: "shed_skin",
        subOrder: 3
    }),
    speedboost: Object.freeze({
        prefix: "speed_boost",
        subOrder: 3
    }),
    baddreams: Object.freeze({
        prefix: "bad_dreams",
        subOrder: 10
    })
});

const STATUSES = Object.freeze([
    "", "brn", "psn", "tox", "par", "slp", "frz"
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

function validConfig(pokemon) {
    return pokemon.config === undefined ||
        pokemon.config === null ||
        isObject(pokemon.config);
}

function validFaintState(pokemon) {
    return pokemon.fainted === undefined ||
        (
            typeof pokemon.fainted === "boolean" &&
            pokemon.fainted ===
                (pokemon.currentHP === 0)
        );
}

function readStatus(pokemon) {
    if (pokemon.statusKnown === false) {
        return null;
    }

    const direct = pokemon.status;
    const configured = pokemon.config?.status;

    if (
        direct !== undefined &&
        configured !== undefined &&
        (direct ?? "") !== (configured ?? "")
    ) {
        return null;
    }

    if (
        direct === undefined &&
        configured === undefined
    ) {
        return null;
    }

    const status = direct ?? configured ?? "";

    return STATUSES.includes(status)
        ? status
        : null;
}

function createAbilityResidualEvents() {
    const events = [];

    for (const [ability, definition] of
        Object.entries(ABILITIES)) {

        for (const side of SIDES) {
            events.push({
                id: definition.prefix +
                    "_residual_" + side,
                order: 10,
                subOrder: definition.subOrder,
                mode: "individual",
                side
            });
        }
    }

    return events;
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
        Object.keys(event).some(
            key => !allowed.includes(key)
        )
    ) {
        return null;
    }

    for (const [ability, definition] of
        Object.entries(ABILITIES)) {

        if (
            event.id === definition.prefix +
                "_residual_" + event.side &&
            event.subOrder === definition.subOrder
        ) {
            return ability;
        }
    }

    return null;
}

function clearMajorStatus(pokemon) {
    pokemon.status = "";
    pokemon.toxicCounter = 0;
    pokemon.sleepState = null;

    if (isObject(pokemon.config)) {
        pokemon.config = {
            ...pokemon.config,
            status: "",
            toxicCounter: 0,
            sleepState: null
        };
    }
}

function resolveShedSkin(state, side) {
    const pokemon = state[side];
    const status = readStatus(pokemon);

    if (status === null) {
        return held("major_status_unknown");
    }

    if (status === "") {
        return resolved(
            state,
            "shed_skin_no_status"
        );
    }

    const cured = structuredClone(state);
    const unchanged = structuredClone(state);

    clearMajorStatus(cured[side]);

    return {
        status: "evaluated",
        outcomes: [
            {
                state: cured,
                probability: 33 / 100,
                reason: "shed_skin_status_cured"
            },
            {
                state: unchanged,
                probability: 67 / 100,
                reason: "shed_skin_status_retained"
            }
        ]
    };
}

function resolveSpeedBoost(state, side) {
    const pokemon = state[side];

    if (
        !Number.isSafeInteger(pokemon.activeTurns) ||
        pokemon.activeTurns < 0
    ) {
        return held("active_turns_unknown");
    }

    if (pokemon.activeTurns === 0) {
        return resolved(
            state,
            "speed_boost_not_active_long_enough"
        );
    }

    if (
        !isObject(pokemon.boosts) ||
        !Number.isInteger(pokemon.boosts.spe) ||
        pokemon.boosts.spe < -6 ||
        pokemon.boosts.spe > 6
    ) {
        return held("speed_stage_unknown");
    }

    if (
        pokemon.config?.boosts !== undefined &&
        (
            !isObject(pokemon.config.boosts) ||
            (
                pokemon.config.boosts.spe !== undefined &&
                pokemon.config.boosts.spe !==
                    pokemon.boosts.spe
            )
        )
    ) {
        return held("speed_stage_conflict");
    }

    if (pokemon.boosts.spe === 6) {
        return resolved(
            state,
            "speed_boost_stage_cap"
        );
    }

    pokemon.boosts.spe++;

    if (
        isObject(pokemon.config) &&
        isObject(pokemon.config.boosts)
    ) {
        pokemon.config.boosts = {
            ...pokemon.config.boosts,
            spe: pokemon.boosts.spe
        };
    }

    return resolved(
        state,
        "speed_boost_stage_increased"
    );
}

function resolveBadDreams(state, side) {
    const targetSide = side === "own"
        ? "enemy"
        : "own";

    const target = state[targetSide];

    if (target.currentHP === 0) {
        return resolved(
            state,
            "bad_dreams_target_fainted"
        );
    }

    const status = readStatus(target);

    if (status === null) {
        return held("target_major_status_unknown");
    }

    if (status !== "slp") {
        return resolved(
            state,
            "bad_dreams_target_not_asleep"
        );
    }

    const ability =
        resolveResidualEffectiveAbility(target);

    if (ability === null) {
        return held("target_effective_ability_unknown");
    }

    if (ability === "magicguard") {
        return resolved(
            state,
            "bad_dreams_magic_guard"
        );
    }

    if (
        !Number.isSafeInteger(target.baseMaxHP) ||
        target.baseMaxHP < 1 ||
        target.baseMaxHP > 714
    ) {
        return held("target_base_max_hp_unknown");
    }

    const damage = Math.max(
        1,
        Math.floor(target.baseMaxHP / 8)
    );

    target.currentHP = Math.max(
        0,
        target.currentHP - damage
    );

    target.fainted = target.currentHP === 0;

    if (isObject(target.config)) {
        target.config = {
            ...target.config,
            curHP: target.currentHP
        };
    }

    return resolved(
        state,
        "bad_dreams_damage"
    );
}

function resolveAbilityResidualEvent(input) {
    if (
        !isObject(input) ||
        !isObject(input.state)
    ) {
        return held("invalid_ability_event_input");
    }

    const ability = identifyEvent(input.event);

    if (ability === null) {
        return held("unsupported_ability_event");
    }

    const state = structuredClone(input.state);
    const side = input.event.side;

    if (
        !isObject(state.field) ||
        !SIDES.every(key =>
            validHP(state[key]) &&
            validConfig(state[key]) &&
            validFaintState(state[key])
        )
    ) {
        return held("invalid_ability_event_state");
    }

    const pokemon = state[side];

    if (pokemon.currentHP === 0) {
        return resolved(
            state,
            "ability_source_fainted"
        );
    }

    if (
        pokemon.active !== undefined &&
        typeof pokemon.active !== "boolean"
    ) {
        return held("source_active_state_unknown");
    }

    if (pokemon.active === false) {
        return resolved(
            state,
            "ability_source_inactive"
        );
    }

    const effective =
        resolveResidualEffectiveAbility(pokemon);

    if (effective === null) {
        return held("effective_ability_unknown");
    }

    if (effective !== ability) {
        return resolved(
            state,
            "ability_not_effective"
        );
    }

    switch (ability) {
        case "shedskin":
            return resolveShedSkin(state, side);

        case "speedboost":
            return resolveSpeedBoost(state, side);

        case "baddreams":
            return resolveBadDreams(state, side);

        default:
            return held("unsupported_ability");
    }
}

module.exports = Object.freeze({
    createAbilityResidualEvents,
    resolveAbilityResidualEvent
});
