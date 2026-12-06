"use strict";

const {isDeepStrictEqual} = require("node:util");

const STATE_KEYS = Object.freeze([
    "currentHP",
    "maxHP",
    "baseMaxHP",
    "item",
    "ability",
    "nature",
    "abilitySuppressed",
    "itemSuppressed",
    "embargo",
    "gluttonyActive",
    "status",
    "toxicCounter",
    "sleepState",
    "confused",
    "confusionState",
    "boosts",
    "focusEnergy"
]);

const MUTABLE_KEYS = Object.freeze([
    "currentHP",
    "item",
    "status",
    "toxicCounter",
    "sleepState",
    "confused",
    "confusionState",
    "boosts",
    "focusEnergy"
]);

const STATS = [
    "atk","def","spa","spd","spe",
    "accuracy","evasion"
];

const FLAGS = Object.freeze({
    diagnosticOnly:true,
    liveStateMutationApplied:false,
    executionAuthorized:false,
    formalEvidenceAuthorized:false,
    productionSelectionAuthorized:false,
    naturalTriggerTimingCalculated:false,
    turnOutcomeCalculated:false,
    battleResultCalculated:false
});

function record(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function own(value,key) {
    return Object.prototype.hasOwnProperty.call(
        value,key
    );
}

function exactKeys(value,keys) {
    return record(value) &&
        Object.keys(value).length === keys.length &&
        keys.every(key => own(value,key));
}

function id(value) {
    return typeof value === "string"
        ? value.toLowerCase().replace(/[^a-z0-9]/g,"")
        : null;
}

function same(key,a,b) {
    if (["item","ability","nature","status"].includes(key)) {
        return typeof a === "string" &&
            typeof b === "string" &&
            id(a) === id(b);
    }

    return isDeepStrictEqual(a,b);
}

function held(reason,detail = null) {
    return {
        status:"held",
        reason,
        detail,
        state:null,
        projectionCalculated:false,
        ...FLAGS
    };
}

function evaluated(state,reason) {
    return {
        status:"evaluated",
        reason,
        state,
        projectionCalculated:true,
        ...FLAGS
    };
}

function validateState(state) {
    if (!exactKeys(state,STATE_KEYS)) {
        return false;
    }

    if (
        !Number.isInteger(state.currentHP) ||
        !Number.isInteger(state.maxHP) ||
        !Number.isInteger(state.baseMaxHP) ||
        state.currentHP < 0 ||
        state.maxHP < 1 ||
        state.maxHP > 714 ||
        state.baseMaxHP < 1 ||
        state.baseMaxHP > 714 ||
        state.currentHP > state.maxHP
    ) {
        return false;
    }

    for (const key of ["item","ability","nature"]) {
        if (typeof state[key] !== "string") {
            return false;
        }
    }

    for (const key of [
        "abilitySuppressed",
        "itemSuppressed",
        "embargo",
        "gluttonyActive",
        "confused",
        "focusEnergy"
    ]) {
        if (typeof state[key] !== "boolean") {
            return false;
        }
    }

    if (
        !["","brn","psn","tox","par","slp","frz"]
            .includes(state.status)
    ) {
        return false;
    }

    if (
        !Number.isInteger(state.toxicCounter) ||
        state.toxicCounter < 0 ||
        state.toxicCounter > 15 ||
        (
            state.status !== "tox" &&
            state.toxicCounter !== 0
        )
    ) {
        return false;
    }

    if (
        state.status === "slp"
            ? !record(state.sleepState)
            : state.sleepState !== null
    ) {
        return false;
    }

    if (
        state.confused
            ? !record(state.confusionState)
            : state.confusionState !== null
    ) {
        return false;
    }

    return exactKeys(state.boosts,STATS) &&
        STATS.every(stat =>
            Number.isInteger(state.boosts[stat]) &&
            state.boosts[stat] >= -6 &&
            state.boosts[stat] <= 6
        );
}

function volatileActivity(value) {
    if (value === undefined ||
        value === null ||
        value === false) {
        return false;
    }

    if (value === true) return true;

    if (!record(value)) return null;

    if (typeof value.active === "boolean") {
        return value.active;
    }

    return null;
}

function projectBerryState(pokemon) {
    if (!record(pokemon)) {
        return held("invalid_pokemon");
    }

    if (
        pokemon.config !== undefined &&
        !record(pokemon.config)
    ) {
        return held("invalid_config");
    }

    if (
        pokemon.volatiles !== undefined &&
        !record(pokemon.volatiles)
    ) {
        return held("invalid_volatiles");
    }

    const state = {};

    for (const key of STATE_KEYS) {
        if (!own(pokemon,key)) {
            return held(
                "required_state_unresolved",
                key
            );
        }

        state[key] = structuredClone(pokemon[key]);
    }

    if (!validateState(state)) {
        return held("invalid_projected_state");
    }

    const config = pokemon.config;

    if (config) {
        for (const key of STATE_KEYS) {
            const alias = key === "currentHP"
                ? "curHP"
                : key;

            if (
                own(config,alias) &&
                !same(key,state[key],config[alias])
            ) {
                return held(
                    "config_state_conflict",
                    alias
                );
            }
        }
    }

    if (
        own(pokemon,"fainted") &&
        pokemon.fainted !== (state.currentHP === 0)
    ) {
        return held("fainted_state_conflict");
    }

    if (
        own(pokemon,"gastroacid") &&
        pokemon.gastroacid !== state.abilitySuppressed
    ) {
        return held("ability_suppression_conflict");
    }

    const aliases = [
        ["embargo","embargo"],
        ["gastroacid","abilitySuppressed"],
        ["confusion","confused"],
        ["focusenergy","focusEnergy"]
    ];

    for (const [alias,key] of aliases) {
        if (
            pokemon.volatiles &&
            own(pokemon.volatiles,alias)
        ) {
            const active = volatileActivity(
                pokemon.volatiles[alias]
            );

            if (active === null) {
                return held(
                    "volatile_activity_unresolved",
                    alias
                );
            }

            if (active !== state[key]) {
                return held(
                    "volatile_state_conflict",
                    alias
                );
            }
        }
    }

    if (
        state.embargo &&
        (
            !record(pokemon.volatiles?.embargo) ||
            pokemon.volatiles.embargo.active !== true ||
            !Number.isInteger(
                pokemon.volatiles.embargo.duration
            ) ||
            pokemon.volatiles.embargo.duration < 1 ||
            pokemon.volatiles.embargo.duration > 5
        )
    ) {
        return held("embargo_duration_unresolved");
    }

    if (
        state.confused &&
        record(pokemon.volatiles?.confusion) &&
        own(pokemon.volatiles.confusion,"time") &&
        pokemon.volatiles.confusion.time !==
            state.confusionState.time
    ) {
        return held("confusion_counter_conflict");
    }

    return evaluated(state,"berry_state_projected");
}

function applyBerryState(pokemon,updated) {
    const original = projectBerryState(pokemon);

    if (original.status !== "evaluated") {
        return original;
    }

    if (!validateState(updated)) {
        return held("invalid_updated_state");
    }

    const previous = original.state;

    for (const key of STATE_KEYS) {
        if (
            !MUTABLE_KEYS.includes(key) &&
            !same(key,previous[key],updated[key])
        ) {
            return held(
                "immutable_state_changed",
                key
            );
        }
    }

    if (
        updated.currentHP < previous.currentHP ||
        (
            previous.currentHP === 0 &&
            !isDeepStrictEqual(previous,updated)
        )
    ) {
        return held("invalid_hp_transition");
    }

    if (
        !same("item",previous.item,updated.item) &&
        (
            previous.item === "" ||
            updated.item !== ""
        )
    ) {
        return held("invalid_item_transition");
    }

    if (
        previous.status !== updated.status &&
        updated.status !== ""
    ) {
        return held("invalid_status_transition");
    }

    const next = structuredClone(pokemon);

    for (const key of MUTABLE_KEYS) {
        next[key] = structuredClone(updated[key]);

        if (next.config) {
            const alias = key === "currentHP"
                ? "curHP"
                : key;

            if (
                own(next.config,alias) ||
                ["curHP","item","status"].includes(alias)
            ) {
                next.config[alias] =
                    structuredClone(updated[key]);
            }
        }
    }

    if (own(next,"fainted")) {
        next.fainted = updated.currentHP === 0;
    }

    if (
        previous.confused !== updated.confused ||
        !isDeepStrictEqual(
            previous.confusionState,
            updated.confusionState
        )
    ) {
        next.volatiles ??= {};

        if (updated.confused) {
            next.volatiles.confusion = {
                ...updated.confusionState,
                active:true
            };
        } else {
            delete next.volatiles.confusion;
        }
    }

    if (previous.focusEnergy !== updated.focusEnergy) {
        next.volatiles ??= {};

        if (updated.focusEnergy) {
            next.volatiles.focusenergy = {
                active:true
            };
        } else {
            delete next.volatiles.focusenergy;
        }
    }

    const roundTrip = projectBerryState(next);

    if (
        roundTrip.status !== "evaluated" ||
        !isDeepStrictEqual(
            roundTrip.state,
            updated
        )
    ) {
        return held(
            "round_trip_state_mismatch",
            roundTrip.reason
        );
    }

    return evaluated(next,"berry_state_applied");
}

module.exports = {
    STATE_KEYS,
    projectBerryState,
    applyBerryState
};
