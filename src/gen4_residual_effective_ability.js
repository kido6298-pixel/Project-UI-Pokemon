"use strict";

const {Dex} = require("pokemon-showdown");

const {
    resolveGen4Effects
} = require("./gen4_effect_suppression");

const dex = Dex.mod("gen4");

function id(value) {
    return String(value ?? "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g,"");
}

function readFlag(value) {
    if (value === undefined) {
        return undefined;
    }

    if (typeof value === "boolean") {
        return value;
    }

    if (
        value &&
        typeof value === "object" &&
        !Array.isArray(value) &&
        typeof value.active === "boolean"
    ) {
        if (
            value.status === "unknown" ||
            value.known === false
        ) {
            return null;
        }

        return value.active;
    }

    return null;
}

function resolveResidualEffectiveAbility(pokemon) {
    if (
        !pokemon ||
        typeof pokemon !== "object" ||
        pokemon.abilityKnown === false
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

    const value = direct ?? configured;

    if (
        typeof value !== "string" ||
        !id(value)
    ) {
        return null;
    }

    const ability = dex.abilities.get(value);

    if (!ability.exists || ability.gen > 4) {
        return null;
    }

    const flags = [
        pokemon.abilitySuppressed,
        pokemon.gastroacid,
        pokemon.volatiles?.gastroacid
    ].map(readFlag);

    if (flags.includes(null)) {
        return null;
    }

    const known = flags.filter(
        flag => flag !== undefined
    );

    if (
        known.includes(true) &&
        known.includes(false)
    ) {
        return null;
    }

    return resolveGen4Effects({
        ability:ability.id,
        item:"",
        embargo:false,
        gastroacid:known.includes(true)
    }).ability;
}

module.exports = Object.freeze({
    resolveResidualEffectiveAbility
});
