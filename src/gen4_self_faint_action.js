"use strict";

const { Dex } = require("pokemon-showdown");

const {
    Pokemon,
    Generations
} = require("@smogon/calc");

const {
    predictDamage
} = require("./damage");

const {
    damageDistribution
} = require("./attack_turn");

const dex = Dex.mod("gen4");
const gen = Generations.get(4);

const SUPPORTED = Object.freeze([
    "explosion",
    "selfdestruct"
]);

const FLAGS = Object.freeze({
    diagnosticOnly: true,
    executionAuthorized: false,
    formalEvidenceAuthorized: false,
    productionSelectionAuthorized: false
});

const STATS = [
    "hp",
    "atk",
    "def",
    "spa",
    "spd",
    "spe"
];

function isObject(value) {
    return value !== null &&
        typeof value === "object" &&
        !Array.isArray(value);
}

function assertKeys(value, allowed, label) {
    if (!isObject(value)) {
        throw new TypeError(`Invalid ${label}`);
    }

    for (const key of Object.keys(value)) {
        if (!allowed.includes(key)) {
            throw new Error(
                `Unsupported ${label} field: ${key}`
            );
        }
    }
}

function integer(value, min, max, label) {
    if (
        !Number.isSafeInteger(value) ||
        value < min ||
        value > max
    ) {
        throw new RangeError(`Invalid ${label}`);
    }
}

function validateStats(
    values,
    allowed,
    min,
    max,
    label
) {
    assertKeys(values, allowed, label);

    for (const [key, value] of
        Object.entries(values)
    ) {
        integer(
            value,
            min,
            max,
            `${label}.${key}`
        );
    }
}

function validatePokemon(input, label) {
    assertKeys(
        input,
        ["species", "config"],
        label
    );

    if (
        typeof input.species !== "string" ||
        !input.species.trim()
    ) {
        throw new TypeError(
            `Invalid ${label} species`
        );
    }

    const species =
        dex.species.get(input.species);

    if (
        !species.exists ||
        species.gen < 1 ||
        species.gen > 4 ||
        species.isNonstandard
    ) {
        throw new Error(
            `Invalid Gen 4 ${label} species`
        );
    }

    const config = input.config;

    assertKeys(
        config,
        [
            "level",
            "nature",
            "ability",
            "item",
            "ivs",
            "evs",
            "boosts",
            "status",
            "curHP",
            "gender"
        ],
        `${label} config`
    );

    integer(
        config.level,
        1,
        100,
        `${label} level`
    );

    integer(
        config.curHP,
        0,
        714,
        `${label} HP`
    );

    if (
        typeof config.ability !== "string" ||
        !config.ability.trim()
    ) {
        throw new Error(
            `Missing ${label} ability`
        );
    }

    const ability =
        dex.abilities.get(config.ability);

    if (
        !ability.exists ||
        ability.gen > 4
    ) {
        throw new Error(
            `Invalid ${label} ability`
        );
    }

    if (typeof config.item !== "string") {
        throw new Error(
            `Missing ${label} item state`
        );
    }

    const item = config.item
        ? dex.items.get(config.item)
        : null;

    if (
        item &&
        (!item.exists || item.gen > 4)
    ) {
        throw new Error(
            `Invalid ${label} item`
        );
    }

    if (
        config.nature !== undefined &&
        (
            typeof config.nature !== "string" ||
            !dex.natures.get(config.nature).exists
        )
    ) {
        throw new Error(
            `Invalid ${label} nature`
        );
    }

    if (
        ![
            undefined,
            "",
            "brn",
            "par",
            "slp",
            "frz",
            "psn",
            "tox"
        ].includes(config.status)
    ) {
        throw new Error(
            `Invalid ${label} status`
        );
    }

    if (config.ivs !== undefined) {
        validateStats(
            config.ivs,
            STATS,
            0,
            31,
            `${label} IVs`
        );
    }

    if (config.evs !== undefined) {
        validateStats(
            config.evs,
            STATS,
            0,
            255,
            `${label} EVs`
        );

        const total = Object.values(
            config.evs
        ).reduce((sum, value) =>
            sum + value, 0
        );

        if (total > 510) {
            throw new Error(
                `Invalid ${label} EV total`
            );
        }
    }

    if (config.boosts !== undefined) {
        validateStats(
            config.boosts,
            STATS.filter(stat => stat !== "hp"),
            -6,
            6,
            `${label} boosts`
        );
    }

    const {
        curHP,
        ...calcConfig
    } = config;

    const pokemon = new Pokemon(
        gen,
        species.name,
        calcConfig
    );

    const maxHP = pokemon.maxHP();

    integer(
        maxHP,
        1,
        714,
        `${label} maximum HP`
    );

    if (curHP > maxHP) {
        throw new Error(
            `${label} HP exceeds maximum`
        );
    }

    return {
        species: species.name,
        config: {
            ...config,
            ability: ability.name,
            item: item?.name ?? ""
        },
        currentHP: curHP,
        maxHP,
        abilityId: ability.id,
        itemId: item?.id ?? ""
    };
}

function flatPokemon(pokemon) {
    return {
        ...pokemon.config,
        species: pokemon.species
    };
}

function predictSelfFaintAction(input) {
    assertKeys(
        input,
        [
            "own",
            "enemy",
            "move",
            "canAct",
            "targetProtected",
            "hitChance"
        ],
        "self-faint input"
    );

    const stable = structuredClone(input);

    const own = validatePokemon(
        stable.own,
        "own"
    );

    const enemy = validatePokemon(
        stable.enemy,
        "enemy"
    );

    if (
        typeof stable.move !== "string" ||
        !stable.move.trim()
    ) {
        throw new TypeError("Invalid move");
    }

    const move = dex.moves.get(stable.move);

    if (
        !move.exists ||
        !SUPPORTED.includes(move.id)
    ) {
        throw new Error(
            "Unsupported self-faint move"
        );
    }

    if (
        typeof stable.canAct !== "boolean" ||
        typeof stable.targetProtected !== "boolean"
    ) {
        throw new TypeError(
            "Explicit action state is required"
        );
    }

    if (
        !Number.isFinite(stable.hitChance) ||
        stable.hitChance < 0 ||
        stable.hitChance > 1
    ) {
        throw new RangeError(
            "Invalid hit probability"
        );
    }

    const outcomes = [];

    let damageCalculated = false;
    let rawDamageRange = null;

    function addOutcome({
        reason,
        probability = 1,
        selfFaint = false,
        enemyHP = enemy.currentHP,
        consumedItem = null
    }) {
        if (probability === 0) return;

        const ownHP = selfFaint
            ? 0
            : own.currentHP;

        const faintOrder = [];

        if (
            selfFaint &&
            own.currentHP > 0
        ) {
            faintOrder.push("own");
        }

        if (
            enemy.currentHP > 0 &&
            enemyHP === 0
        ) {
            faintOrder.push("enemy");
        }

        outcomes.push({
            reason,
            probability,
            ownHP,
            enemyHP,

            selfFaintedByMove: selfFaint,

            enemyDamage:
                enemy.currentHP - enemyHP,

            consumedEnemyItem:
                consumedItem,

            faintOrder
        });
    }

    function finish() {
        const probabilitySum =
            outcomes.reduce(
                (sum, outcome) =>
                    sum + outcome.probability,
                0
            );

        if (
            outcomes.length === 0 ||
            Math.abs(probabilitySum - 1) > 1e-9
        ) {
            throw new Error(
                "Invalid action distribution"
            );
        }

        for (const outcome of outcomes) {
            outcome.probability /=
                probabilitySum;

            integer(
                outcome.ownHP,
                0,
                own.currentHP,
                "outcome own HP"
            );

            integer(
                outcome.enemyHP,
                0,
                enemy.currentHP,
                "outcome enemy HP"
            );
        }

        function probabilityOf(predicate) {
            return outcomes.reduce(
                (sum, outcome) =>
                    sum + (
                        predicate(outcome)
                            ? outcome.probability
                            : 0
                    ),
                0
            );
        }

        return {
            status: "evaluated",

            moveId: move.id,
            moveName: move.name,
            basePower: move.basePower,

            ownCurrentHP: own.currentHP,
            ownMaxHP: own.maxHP,

            enemyCurrentHP: enemy.currentHP,
            enemyMaxHP: enemy.maxHP,

            rawDamageRange,
            damageCalculated,
            outcomes,

            probabilitySum:
                outcomes.reduce(
                    (sum, outcome) =>
                        sum + outcome.probability,
                    0
                ),

            selfFaintChance:
                probabilityOf(
                    outcome =>
                        outcome.selfFaintedByMove
                ),

            enemyKOChance:
                probabilityOf(
                    outcome =>
                        outcome.enemyHP === 0
                ),

            hitChanceSource:
                "caller_supplied",

            actionStateSource:
                "caller_supplied",

            mechanicsCoverage:
                "conditional_self_faint_action",

            turnOutcomeCalculated: false,
            battleResultCalculated: false,

            ...FLAGS
        };
    }

    function held(reason) {
        return {
            status: "held",
            reason,
            moveId: move.id,
            outcomes: [],
            score: null,
            damageCalculated,
            turnOutcomeCalculated: false,
            battleResultCalculated: false,
            ...FLAGS
        };
    }

    // A fainted Pokemon cannot act.
    if (own.currentHP === 0) {
        addOutcome({
            reason: "user_already_fainted"
        });

        return finish();
    }

    // Action prevention is supplied by the
    // caller, not inferred from status alone.
    if (!stable.canAct) {
        addOutcome({
            reason: "action_prevented"
        });

        return finish();
    }

    // In the tested Gen 4 reference behavior,
    // an unavailable target does not trigger
    // self-fainting.
    if (enemy.currentHP === 0) {
        addOutcome({
            reason: "no_target"
        });

        return finish();
    }

    // Damp prevents the action itself.
    // Mold Breaker bypasses opposing Damp.
    const ownDamp =
        own.abilityId === "damp";

    const enemyDamp =
        enemy.abilityId === "damp" &&
        own.abilityId !== "moldbreaker";

    if (ownDamp || enemyDamp) {
        addOutcome({
            reason: "blocked_damp"
        });

        return finish();
    }

    if (stable.targetProtected) {
        addOutcome({
            reason: "protected",
            selfFaint: true
        });

        return finish();
    }

    if (stable.hitChance === 0) {
        addOutcome({
            reason: "miss",
            selfFaint: true
        });

        return finish();
    }

    const damage = predictDamage({
        attacker: flatPokemon(own),
        defender: flatPokemon(enemy),
        move: move.name
    });

    damageCalculated = true;

    if (
        !Array.isArray(damage.rolls) ||
        damage.rolls.length < 1 ||
        damage.rolls.length > 16 ||
        damage.rolls.some(
            value =>
                !Number.isSafeInteger(value) ||
                value < 0
        ) ||
        damage.currentHP !== enemy.currentHP ||
        damage.maxHP !== enemy.maxHP
    ) {
        throw new Error(
            "Invalid self-faint damage result"
        );
    }

    rawDamageRange = [
        Math.min(...damage.rolls),
        Math.max(...damage.rolls)
    ];

    if (damage.rolls.every(value => value === 0)) {
        addOutcome({
            reason: "immune_or_zero_damage",
            selfFaint: true
        });

        return finish();
    }

    // Focus Band introduces a separate
    // probabilistic survival mechanism.
    // Do not silently assume its outcome.
    if (
        enemy.itemId === "focusband" &&
        damage.rolls.some(
            value => value >= enemy.currentHP
        )
    ) {
        return held(
            "focus_band_resolution_pending"
        );
    }

    if (stable.hitChance < 1) {
        addOutcome({
            reason: "miss",
            probability:
                1 - stable.hitChance,
            selfFaint: true
        });
    }

    const rolls = damageDistribution(
        damage.rolls,
        1
    );

    for (const roll of rolls) {
        let enemyHP = Math.max(
            0,
            enemy.currentHP - roll.damage
        );

        let reason = "hit";
        let consumedItem = null;

        if (
            enemyHP === 0 &&
            enemy.itemId === "focussash" &&
            enemy.currentHP === enemy.maxHP
        ) {
            enemyHP = 1;
            reason = "focus_sash_survival";
            consumedItem = "Focus Sash";
        }

        addOutcome({
            reason,

            probability:
                stable.hitChance *
                roll.probability,

            selfFaint: true,
            enemyHP,
            consumedItem
        });
    }

    return finish();
}

module.exports = Object.freeze({
    SUPPORTED,
    predictSelfFaintAction
});
